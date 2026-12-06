// EQtxt Windows shell: a faithful port of desktop/eqtxt.c (GTK/WebKitGTK)
// to Win32 + WebView2. Same window, same ui/notepad.html next to the exe,
// same "eqtxt" script-message protocol, same result callback
// (window.eqtxtOfficeResult), same --chat behaviour. The page only speaks
// window.webkit.messageHandlers.eqtxt, so the shell injects a shim that
// forwards those posts to window.chrome.webview.postMessage.
#include <windows.h>
#include <commdlg.h>
#include <shlobj.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <string>
#include <vector>
#include "WebView2.h"

static const size_t OFFICE_LIMIT = 5000000;

static HWND g_window = NULL;
static ICoreWebView2Environment *g_env = NULL;
static ICoreWebView2Controller *g_controller = NULL;
static ICoreWebView2 *g_webview = NULL;
static bool g_debug = false;

typedef HRESULT(STDAPICALLTYPE *CreateEnvFn)(PCWSTR, PCWSTR,
                                             ICoreWebView2EnvironmentOptions *,
                                             ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler *);

// ---------- small helpers ----------

static std::wstring exe_dir() {
  wchar_t path[MAX_PATH];
  DWORD n = GetModuleFileNameW(NULL, path, MAX_PATH);
  std::wstring p(path, n);
  size_t slash = p.find_last_of(L'\\');
  return slash == std::wstring::npos ? L"." : p.substr(0, slash);
}

static bool file_exists(const std::wstring &p) {
  DWORD a = GetFileAttributesW(p.c_str());
  return a != INVALID_FILE_ATTRIBUTES && !(a & FILE_ATTRIBUTE_DIRECTORY);
}

static std::wstring file_uri(const std::wstring &path) {
  std::wstring uri = L"file:///";
  for (wchar_t c : path) {
    if (c == L'\\') uri += L'/';
    else if (c == L' ') uri += L"%20";
    else if (c == L'#') uri += L"%23";
    else uri += c;
  }
  return uri;
}

static const char B64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

static std::string b64_encode(const std::vector<unsigned char> &in) {
  std::string out;
  size_t i = 0;
  while (i + 3 <= in.size()) {
    unsigned v = (in[i] << 16) | (in[i + 1] << 8) | in[i + 2];
    out += B64[(v >> 18) & 63]; out += B64[(v >> 12) & 63];
    out += B64[(v >> 6) & 63];  out += B64[v & 63];
    i += 3;
  }
  if (in.size() - i == 1) {
    unsigned v = in[i] << 16;
    out += B64[(v >> 18) & 63]; out += B64[(v >> 12) & 63]; out += "==";
  } else if (in.size() - i == 2) {
    unsigned v = (in[i] << 16) | (in[i + 1] << 8);
    out += B64[(v >> 18) & 63]; out += B64[(v >> 12) & 63]; out += B64[(v >> 6) & 63]; out += "=";
  }
  return out;
}

static std::vector<unsigned char> b64_decode(const std::string &in) {
  std::vector<int> t(256, -1);
  for (int i = 0; i < 64; i++) t[(unsigned char)B64[i]] = i;
  std::vector<unsigned char> out;
  int val = 0, bits = -8;
  for (unsigned char c : in) {
    if (t[c] < 0) {
      if (c == '=') break;
      continue;
    }
    val = (val << 6) | t[c];
    bits += 6;
    if (bits >= 0) {
      out.push_back((unsigned char)((val >> bits) & 0xFF));
      bits -= 8;
    }
  }
  return out;
}

static std::string wide_to_utf8(const std::wstring &w) {
  if (w.empty()) return "";
  int n = WideCharToMultiByte(CP_UTF8, 0, w.c_str(), (int)w.size(), NULL, 0, NULL, NULL);
  std::string s(n, 0);
  WideCharToMultiByte(CP_UTF8, 0, w.c_str(), (int)w.size(), &s[0], n, NULL, NULL);
  return s;
}

static std::wstring utf8_to_wide(const std::string &s) {
  if (s.empty()) return L"";
  int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), NULL, 0);
  std::wstring w(n, 0);
  MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), &w[0], n);
  return w;
}

// ---------- office bridge (mirrors on_office_message in eqtxt.c) ----------

static void office_result(const std::string &json) {
  if (!g_webview) return;
  std::wstring script = L"window.eqtxtOfficeResult&&window.eqtxtOfficeResult(" +
                        utf8_to_wide(json) + L")";
  g_webview->ExecuteScript(script.c_str(), NULL);
}

static std::string json_escape(const std::string &s) {
  std::string out;
  for (char c : s) {
    if (c == '"' || c == '\\') { out += '\\'; out += c; }
    else if ((unsigned char)c < 0x20) { char b[8]; snprintf(b, sizeof b, "\\u%04x", c); out += b; }
    else out += c;
  }
  return out;
}

static std::wstring choose_path(bool save) {
  wchar_t buf[MAX_PATH] = {0};
  if (save) wcscpy(buf, L"document.docx");
  OPENFILENAMEW ofn = {0};
  ofn.lStructSize = sizeof(ofn);
  ofn.hwndOwner = g_window;
  ofn.lpstrFilter = save
      ? L"Word document (*.docx)\0*.docx\0"
      : L"EQtxt documents (*.docx;*.md;*.typ)\0*.docx;*.md;*.typ\0Word document (*.docx)\0*.docx\0Markdown (*.md)\0*.md\0Typst (*.typ)\0*.typ\0All files (*.*)\0*.*\0";
  ofn.lpstrFile = buf;
  ofn.nMaxFile = MAX_PATH;
  ofn.lpstrTitle = save ? L"Save Word document" : L"Open document";
  if (save) {
    ofn.Flags = OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST;
    if (!GetSaveFileNameW(&ofn)) return L"";
  } else {
    ofn.Flags = OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST;
    if (!GetOpenFileNameW(&ofn)) return L"";
  }
  return std::wstring(buf);
}

static void log_message(const std::string &text) {
  wchar_t temp[MAX_PATH];
  DWORD n = GetTempPathW(MAX_PATH, temp);
  std::wstring log = std::wstring(temp, n) + L"eqtxt-edge.log";
  FILE *f = _wfopen(log.c_str(), L"a");
  if (f) {
    fprintf(f, "%s\n", text.c_str());
    fclose(f);
  }
  fprintf(stderr, "EQTXT %s\n", text.c_str());
}

static void on_office_message(const std::wstring &msgw) {
  std::string message = wide_to_utf8(msgw);
  if (message.rfind("log:", 0) == 0) {
    log_message(message.substr(4));
    return;
  }
  if (message == "open") {
    std::wstring path = choose_path(false);
    if (path.empty()) {
      office_result("{\"ok\":false,\"op\":\"open\",\"error\":\"cancelled\"}");
    } else {
      HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, NULL,
                             OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
      bool ok = false;
      std::vector<unsigned char> bytes;
      if (h != INVALID_HANDLE_VALUE) {
        LARGE_INTEGER size;
        if (GetFileSizeEx(h, &size) && size.QuadPart <= (LONGLONG)OFFICE_LIMIT) {
          bytes.resize((size_t)size.QuadPart);
          DWORD read = 0;
          ok = bytes.empty() ||
               (ReadFile(h, bytes.data(), (DWORD)bytes.size(), &read, NULL) && read == bytes.size());
        }
        CloseHandle(h);
      }
      if (!ok) {
        office_result("{\"ok\":false,\"op\":\"open\",\"error\":\"Could not read that file.\"}");
      } else {
        size_t slash = path.find_last_of(L"\\/");
        std::wstring base = slash == std::wstring::npos ? path : path.substr(slash + 1);
        office_result("{\"ok\":true,\"op\":\"open\",\"name\":\"" +
                      json_escape(wide_to_utf8(base)) + "\",\"data\":\"" +
                      b64_encode(bytes) + "\"}");
      }
    }
  } else if (message.rfind("save:", 0) == 0) {
    std::vector<unsigned char> bytes = b64_decode(message.substr(5));
    std::wstring path = choose_path(true);
    if (path.empty()) {
      office_result("{\"ok\":false,\"op\":\"save\",\"error\":\"cancelled\"}");
    } else {
      std::wstring target = path;
      if (target.size() < 5 || _wcsicmp(target.c_str() + target.size() - 5, L".docx") != 0)
        target += L".docx";
      bool ok = false;
      if (bytes.size() <= OFFICE_LIMIT) {
        HANDLE h = CreateFileW(target.c_str(), GENERIC_WRITE, 0, NULL, CREATE_ALWAYS,
                               FILE_ATTRIBUTE_NORMAL, NULL);
        if (h != INVALID_HANDLE_VALUE) {
          DWORD written = 0;
          ok = bytes.empty() ||
               (WriteFile(h, bytes.data(), (DWORD)bytes.size(), &written, NULL) &&
                written == bytes.size());
          CloseHandle(h);
        }
      }
      office_result(ok ? "{\"ok\":true,\"op\":\"save\"}"
                       : "{\"ok\":false,\"op\":\"save\",\"error\":\"Could not save that Word file.\"}");
    }
  } else {
    office_result("{\"ok\":false,\"op\":\"save\",\"error\":\"Unknown file request.\"}");
  }
}

// ---------- COM callback helpers ----------

// Mingw has no __uuidof for the WebView2 handler interfaces, so their IIDs
// (taken from the SDK's WebView2.h MIDL_INTERFACE lines) are spelled out here.
template <typename T> const GUID &handler_iid();
template <> const GUID &handler_iid<ICoreWebView2WebMessageReceivedEventHandler>() {
  static const GUID iid = {0x57213f19, 0x00e6, 0x49fa, {0x8e, 0x07, 0x89, 0x8e, 0xa0, 0x1e, 0xcb, 0xd2}};
  return iid;
}
template <> const GUID &handler_iid<ICoreWebView2NavigationCompletedEventHandler>() {
  static const GUID iid = {0xd33a35bf, 0x1c49, 0x4f98, {0x93, 0xab, 0x00, 0x6e, 0x05, 0x33, 0xfe, 0x1c}};
  return iid;
}
template <> const GUID &handler_iid<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>() {
  static const GUID iid = {0x4e8a3389, 0xc9d8, 0x4bd2, {0xb6, 0xb5, 0x12, 0x4f, 0xee, 0x6c, 0xc1, 0x4d}};
  return iid;
}
template <> const GUID &handler_iid<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>() {
  static const GUID iid = {0x6c4819f3, 0xc9b7, 0x4260, {0x81, 0x27, 0xc9, 0xf5, 0xbd, 0xe7, 0xf6, 0x8c}};
  return iid;
}
template <> const GUID &handler_iid<ICoreWebView2PermissionRequestedEventHandler>() {
  static const GUID iid = {0x15e1c6a3, 0xc72a, 0x4df3, {0x91, 0xd7, 0xd0, 0x97, 0xfb, 0xec, 0x6b, 0xfd}};
  return iid;
}

template <typename T>
class Handler : public T {
 public:
  ULONG STDMETHODCALLTYPE AddRef() override { return ++refs_; }
  ULONG STDMETHODCALLTYPE Release() override {
    ULONG r = --refs_;
    if (r == 0) delete this;
    return r;
  }
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **ppv) override {
    if (IsEqualGUID(riid, IID_IUnknown) || IsEqualGUID(riid, handler_iid<T>())) {
      *ppv = static_cast<T *>(this);
      AddRef();
      return S_OK;
    }
    *ppv = NULL;
    return E_NOINTERFACE;
  }
 private:
  ULONG refs_ = 1;
};

class MsgHandler : public Handler<ICoreWebView2WebMessageReceivedEventHandler> {
 public:
  HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2 *sender,
                                   ICoreWebView2WebMessageReceivedEventArgs *args) override {
    (void)sender;
    LPWSTR raw = NULL;
    if (SUCCEEDED(args->TryGetWebMessageAsString(&raw)) && raw) {
      on_office_message(std::wstring(raw));
      CoTaskMemFree(raw);
    }
    return S_OK;
  }
};

// The page's own right-click Paste uses the async clipboard API, which makes
// Chromium ask for clipboard permission; the prompt steals focus and the
// paste is lost. This is the user's own clipboard in their own app, so the
// shell grants clipboard reads outright and the prompt never appears. Every
// other permission kind keeps the default behaviour.
class PermHandler : public Handler<ICoreWebView2PermissionRequestedEventHandler> {
 public:
  HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2 *sender,
                                   ICoreWebView2PermissionRequestedEventArgs *args) override {
    (void)sender;
    COREWEBVIEW2_PERMISSION_KIND kind = COREWEBVIEW2_PERMISSION_KIND_UNKNOWN_PERMISSION;
    if (SUCCEEDED(args->get_PermissionKind(&kind)) &&
        kind == COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ) {
      args->put_State(COREWEBVIEW2_PERMISSION_STATE_ALLOW);
    }
    return S_OK;
  }
};

class NavHandler : public Handler<ICoreWebView2NavigationCompletedEventHandler> {
 public:
  HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2 *sender,
                                   ICoreWebView2NavigationCompletedEventArgs *args) override {
    (void)args;
    if (g_debug) sender->ExecuteScript(L"window.__eqtxtEdgeDebug=true", NULL);
    return S_OK;
  }
};

class ControllerHandler : public Handler<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler> {
 public:
  HRESULT STDMETHODCALLTYPE Invoke(HRESULT result, ICoreWebView2Controller *controller) override {
    if (FAILED(result) || !controller) {
      fprintf(stderr, "EQtxt could not create its window control.\n");
      PostQuitMessage(1);
      return S_OK;
    }
    // The controller arrives as a borrowed reference: AddRef before storing,
    // or the runtime releases it when this callback returns and the browser
    // process shuts down, leaving a blank window that never navigates.
    g_controller = controller;
    controller->AddRef();
    controller->get_CoreWebView2(&g_webview);
    ICoreWebView2Settings *settings = NULL;
    if (SUCCEEDED(g_webview->get_Settings(&settings)) && settings) {
      settings->put_IsScriptEnabled(TRUE);
      settings->put_IsWebMessageEnabled(TRUE);
      // The page draws the math menu; the browser editing menu must not replace it.
      settings->put_AreDefaultContextMenusEnabled(FALSE);
      settings->Release();
    }
    g_webview->AddScriptToExecuteOnDocumentCreated(
        L"window.webkit={messageHandlers:{eqtxt:{postMessage:function(s){window.chrome.webview.postMessage(s);}}}};",
        NULL);
    EventRegistrationToken tok;
    g_webview->add_WebMessageReceived(new MsgHandler(), &tok);
    g_webview->add_PermissionRequested(new PermHandler(), &tok);
    g_webview->add_NavigationCompleted(new NavHandler(), &tok);
    RECT rc;
    GetClientRect(g_window, &rc);
    controller->put_Bounds(rc);
    std::wstring page = exe_dir() + L"\\ui\\notepad.html";
    g_webview->Navigate(file_uri(page).c_str());
    return S_OK;
  }
};

class EnvHandler : public Handler<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler> {
 public:
  HRESULT STDMETHODCALLTYPE Invoke(HRESULT result, ICoreWebView2Environment *env) override {
    if (FAILED(result) || !env) {
      fprintf(stderr, "EQtxt could not start the WebView2 runtime.\n");
      PostQuitMessage(1);
      return S_OK;
    }
    // Same borrowed-reference rule as the controller: hold the environment
    // for the life of the process.
    g_env = env;
    env->AddRef();
    env->CreateCoreWebView2Controller(g_window, new ControllerHandler());
    return S_OK;
  }
};

// ---------- chat mode (mirrors open_web_chat in eqtxt.c) ----------

static int open_web_chat() {
  printf("EQtxt chat is a webpage. This window is the document.\n");
  std::wstring from_exe = exe_dir() + L"\\versions\\3-chat\\index.html";
  wchar_t cwd[MAX_PATH];
  GetCurrentDirectoryW(MAX_PATH, cwd);
  std::wstring from_cwd = std::wstring(cwd) + L"\\versions\\3-chat\\index.html";
  const std::wstring *found = NULL;
  if (file_exists(from_exe)) found = &from_exe;
  if (file_exists(from_cwd)) found = &from_cwd;
  if (!found) {
    printf("The chat page was not found next to this program.\n");
    printf("From a checkout: npm run dev -- --port 5173\n");
    printf("Then open http://127.0.0.1:5173/versions/3-chat/\n");
    return 1;
  }
  std::string shown = wide_to_utf8(file_uri(*found));
  HINSTANCE r = ShellExecuteW(NULL, L"open", found->c_str(), NULL, NULL, SW_SHOWNORMAL);
  if ((INT_PTR)r <= 32) {
    printf("Could not open a browser.\nOpen this file yourself:\n%s\n", shown.c_str());
    return 1;
  }
  printf("Opening %s\n", shown.c_str());
  return 0;
}

// ---------- main ----------

static LRESULT CALLBACK wnd_proc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
  switch (msg) {
    case WM_SIZE:
      if (g_controller) {
        RECT rc;
        GetClientRect(hwnd, &rc);
        g_controller->put_Bounds(rc);
      }
      return 0;
    case WM_DESTROY:
      // No controller Close() here: process exit tears the WebView down, and
      // calling into the controller during window destruction is what crashed
      // the first builds on close.
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(hwnd, msg, wp, lp);
}

int main(int argc, char **argv) {
  bool chat_mode = false;
  for (int i = 1; i < argc; i++)
    if (strcmp(argv[i], "--chat") == 0) chat_mode = true;
  if (chat_mode) return open_web_chat();

  g_debug = getenv("EQTXT_EDGE_DEBUG") != NULL;

  std::wstring page = exe_dir() + L"\\ui\\notepad.html";
  if (!file_exists(page)) {
    fprintf(stderr, "EQtxt could not find %s\n", wide_to_utf8(page).c_str());
    return 1;
  }

  std::wstring loader = exe_dir() + L"\\WebView2Loader.dll";
  HMODULE dll = LoadLibraryW(loader.c_str());
  if (!dll) dll = LoadLibraryW(L"WebView2Loader.dll");
  if (!dll) {
    fprintf(stderr, "EQtxt could not find WebView2Loader.dll\n");
    return 1;
  }
  CreateEnvFn create_env = (CreateEnvFn)GetProcAddress(dll, "CreateCoreWebView2EnvironmentWithOptions");
  if (!create_env) {
    fprintf(stderr, "EQtxt could not load the WebView2 loader.\n");
    return 1;
  }

  CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);

  HINSTANCE inst = GetModuleHandleW(NULL);
  WNDCLASSW wc = {0};
  wc.lpfnWndProc = wnd_proc;
  wc.hInstance = inst;
  wc.lpszClassName = L"EQtxtWindow";
  wc.hCursor = LoadCursorW(NULL, IDC_ARROW);
  RegisterClassW(&wc);
  g_window = CreateWindowExW(0, L"EQtxtWindow", L"EQtxt", WS_OVERLAPPEDWINDOW,
                             CW_USEDEFAULT, CW_USEDEFAULT, 960, 700, NULL, NULL, inst, NULL);
  if (!g_window) return 1;

  wchar_t appdata[MAX_PATH];
  std::wstring data_dir;
  if (SUCCEEDED(SHGetFolderPathW(NULL, CSIDL_LOCAL_APPDATA, NULL, 0, appdata)))
    data_dir = std::wstring(appdata) + L"\\eqtxt";
  else
    data_dir = exe_dir() + L"\\eqtxt-data";
  CreateDirectoryW(data_dir.c_str(), NULL);

  HRESULT hr = create_env(NULL, data_dir.c_str(), NULL, new EnvHandler());
  if (FAILED(hr)) {
    fprintf(stderr, "EQtxt could not start the WebView2 runtime.\n");
    return 1;
  }

  ShowWindow(g_window, SW_SHOW);
  UpdateWindow(g_window);

  MSG msg;
  while (GetMessageW(&msg, NULL, 0, 0)) {
    TranslateMessage(&msg);
    DispatchMessageW(&msg);
  }
  return (int)msg.wParam;
}
