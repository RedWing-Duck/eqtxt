#include <gtk/gtk.h>
#include <jsc/jsc.h>
#include <libgen.h>
#include <limits.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <webkit2/webkit2.h>

static gboolean chat_mode = FALSE;

static char *ui_uri(void) {
  char exe[PATH_MAX];
  ssize_t n = readlink("/proc/self/exe", exe, sizeof exe - 1);
  if (n < 0) return NULL;
  exe[n] = 0;
  char *dir = dirname(exe);
  char *path = g_build_filename(dir, "ui", "notepad.html", NULL);
  if (!g_file_test(path, G_FILE_TEST_IS_REGULAR)) {
    g_printerr("EQtxt could not find %s\n", path);
    g_free(path);
    return NULL;
  }
  char *uri = g_filename_to_uri(path, NULL, NULL);
  g_free(path);
  return uri;
}

/* The chat is the webpage in versions/3-chat. This opens it, or prints where it is. */
static int open_web_chat(void) {
  g_print("EQtxt chat is a webpage. This window is the document.\n");
  char exe[PATH_MAX];
  ssize_t n = readlink("/proc/self/exe", exe, sizeof exe - 1);
  char *cwd = g_get_current_dir();
  char *candidates[3] = {0};
  int count = 0;
  if (n > 0) {
    exe[n] = 0;
    char *dir = dirname(exe);
    candidates[count++] = g_build_filename(dir, "versions", "3-chat", "index.html", NULL);
  }
  candidates[count++] = g_build_filename(cwd, "versions", "3-chat", "index.html", NULL);
  g_free(cwd);
  char *found = NULL;
  for (int i = 0; i < count; i++) {
    if (candidates[i] && g_file_test(candidates[i], G_FILE_TEST_IS_REGULAR)) found = candidates[i];
  }
  int status = 0;
  if (found) {
    char *uri = g_filename_to_uri(found, NULL, NULL);
    char *argv[] = {"xdg-open", uri, NULL};
    GError *error = NULL;
    if (!g_spawn_async(NULL, argv, NULL, G_SPAWN_SEARCH_PATH, NULL, NULL, NULL, &error)) {
      g_printerr("Could not open a browser (%s).\nOpen this file yourself:\n%s\n",
                 error ? error->message : "xdg-open failed", uri);
      g_clear_error(&error);
      status = 1;
    } else {
      g_print("Opening %s\n", uri);
    }
    g_free(uri);
  } else {
    g_print("The chat page was not found next to this program.\n");
    g_print("From a checkout: npm run dev -- --port 5173\n");
    g_print("Then open http://127.0.0.1:5173/versions/3-chat/\n");
    status = 1;
  }
  for (int i = 0; i < count; i++) g_free(candidates[i]);
  return status;
}

static WebKitWebView *app_view;
static GtkWindow *app_window;
static const gsize OFFICE_LIMIT = 5000000;

static void office_result(const char *json) {
  char *script = g_strdup_printf(
      "window.eqtxtOfficeResult&&window.eqtxtOfficeResult(%s)", json);
  webkit_web_view_run_javascript(app_view, script, NULL, NULL, NULL);
  g_free(script);
}

static char *json_escape_name(const char *name) {
  GString *escaped = g_string_new(NULL);
  for (const guchar *ch = (const guchar *)name; *ch; ch++) {
    if (*ch == '"' || *ch == '\\')
      g_string_append_c(escaped, '\\');
    if (*ch < 0x20)
      g_string_append_printf(escaped, "\\u%04x", (unsigned)*ch);
    else
      g_string_append_c(escaped, *ch);
  }
  return g_string_free(escaped, FALSE);
}

static void add_file_filter(GtkFileChooser *chooser, const char *name, const char *pattern) {
  GtkFileFilter *filter = gtk_file_filter_new();
  gtk_file_filter_set_name(filter, name);
  gtk_file_filter_add_pattern(filter, pattern);
  gtk_file_chooser_add_filter(chooser, filter);
}

static char *choose_path(const char *title, GtkFileChooserAction action) {
  GtkWidget *dialog = gtk_file_chooser_dialog_new(
      title, app_window, action, "_Cancel", GTK_RESPONSE_CANCEL,
      action == GTK_FILE_CHOOSER_ACTION_SAVE ? "_Save" : "_Open",
      GTK_RESPONSE_ACCEPT, NULL);
  GtkFileChooser *chooser = GTK_FILE_CHOOSER(dialog);
  add_file_filter(chooser, "Word document (*.docx)", "*.docx");
  if (action == GTK_FILE_CHOOSER_ACTION_SAVE) {
    gtk_file_chooser_set_do_overwrite_confirmation(chooser, TRUE);
    gtk_file_chooser_set_current_name(chooser, "document.docx");
  } else {
    add_file_filter(chooser, "Markdown (*.md)", "*.md");
    add_file_filter(chooser, "Typst (*.typ)", "*.typ");
    add_file_filter(chooser, "All files", "*");
  }
  char *path = NULL;
  if (gtk_dialog_run(GTK_DIALOG(dialog)) == GTK_RESPONSE_ACCEPT)
    path = gtk_file_chooser_get_filename(GTK_FILE_CHOOSER(dialog));
  gtk_widget_destroy(dialog);
  return path;
}

static void on_office_message(WebKitUserContentManager *manager,
                              WebKitJavascriptResult *result, gpointer data) {
  (void)manager;
  (void)data;
  JSCValue *value = webkit_javascript_result_get_js_value(result);
  if (!jsc_value_is_string(value)) {
    office_result("{\"ok\":false,\"op\":\"save\",\"error\":\"Bad file request.\"}");
    return;
  }
  char *message = jsc_value_to_string(value);
  if (g_str_has_prefix(message, "log:")) {
    FILE *log = fopen("/tmp/eqtxt-edge.log", "a");
    if (log) {
      fprintf(log, "%s\n", message + 4);
      fclose(log);
    }
    g_printerr("EQTXT %s\n", message + 4);
    g_free(message);
    return;
  }
  if (g_strcmp0(message, "open") == 0) {
    char *path = choose_path("Open document", GTK_FILE_CHOOSER_ACTION_OPEN);
    if (!path) {
      office_result("{\"ok\":false,\"op\":\"open\",\"error\":\"cancelled\"}");
    } else {
      gchar *contents = NULL;
      gsize length = 0;
      GError *error = NULL;
      if (!g_file_get_contents(path, &contents, &length, &error) || length > OFFICE_LIMIT) {
        office_result("{\"ok\":false,\"op\":\"open\",\"error\":\"Could not read that file.\"}");
        g_clear_error(&error);
      } else {
        gchar *b64 = g_base64_encode((const guchar *)contents, length);
        char *basename = g_filename_display_basename(path);
        char *name = json_escape_name(basename);
        char *json = g_strdup_printf(
            "{\"ok\":true,\"op\":\"open\",\"name\":\"%s\",\"data\":\"%s\"}", name, b64);
        office_result(json);
        g_free(json);
        g_free(name);
        g_free(basename);
        g_free(b64);
      }
      g_free(contents);
      g_free(path);
    }
  } else if (g_str_has_prefix(message, "save:")) {
    gsize length = 0;
    guchar *bytes = g_base64_decode(message + 5, &length);
    char *path = choose_path("Save Word document", GTK_FILE_CHOOSER_ACTION_SAVE);
    if (!path) {
      office_result("{\"ok\":false,\"op\":\"save\",\"error\":\"cancelled\"}");
    } else {
      char *target = path;
      if (!g_str_has_suffix(path, ".docx"))
        target = g_strdup_printf("%s.docx", path);
      GError *error = NULL;
      if (!bytes || length > OFFICE_LIMIT ||
          !g_file_set_contents(target, (const char *)bytes, (gssize)length, &error)) {
        office_result("{\"ok\":false,\"op\":\"save\",\"error\":\"Could not save that Word file.\"}");
        g_clear_error(&error);
      } else office_result("{\"ok\":true,\"op\":\"save\"}");
      if (target != path) g_free(target);
      g_free(path);
    }
    g_free(bytes);
  } else office_result("{\"ok\":false,\"op\":\"save\",\"error\":\"Unknown file request.\"}");
  g_free(message);
}

static void on_load_changed(WebKitWebView *web, WebKitLoadEvent event, gpointer data) {
  (void)data;
  if (event != WEBKIT_LOAD_FINISHED || !g_getenv("EQTXT_EDGE_DEBUG")) return;
  webkit_web_view_run_javascript(web, "window.__eqtxtEdgeDebug=true", NULL, NULL, NULL);
}

static gboolean hide_webkit_menu(WebKitWebView *view, WebKitContextMenu *menu,
                                 GdkEvent *event, WebKitHitTestResult *hit,
                                 gpointer data) {
  (void)view;
  (void)menu;
  (void)event;
  (void)hit;
  (void)data;
  return TRUE;
}

static void activate(GtkApplication *app, gpointer user_data) {
  (void)user_data;
  char *uri = ui_uri();
  if (!uri) {
    g_application_quit(G_APPLICATION(app));
    return;
  }
  GtkWidget *window = gtk_application_window_new(app);
  gtk_window_set_title(GTK_WINDOW(window), "EQtxt");
  gtk_window_set_default_size(GTK_WINDOW(window), 960, 700);
  char *data = g_build_filename(g_get_user_data_dir(), "eqtxt", NULL);
  char *cache = g_build_filename(g_get_user_cache_dir(), "eqtxt", NULL);
  g_mkdir_with_parents(data, 0700);
  g_mkdir_with_parents(cache, 0700);
  WebKitWebsiteDataManager *manager = webkit_website_data_manager_new(
      "base-data-directory", data, "base-cache-directory", cache, NULL);
  WebKitWebContext *context =
      webkit_web_context_new_with_website_data_manager(manager);
  WebKitWebView *view = WEBKIT_WEB_VIEW(webkit_web_view_new_with_context(context));
  WebKitSettings *settings = webkit_web_view_get_settings(view);
  webkit_settings_set_enable_javascript(settings, TRUE);
  webkit_settings_set_allow_file_access_from_file_urls(settings, TRUE);
  webkit_settings_set_allow_universal_access_from_file_urls(settings, TRUE);
  webkit_settings_set_javascript_can_access_clipboard(settings, TRUE);
  app_view = view;
  app_window = GTK_WINDOW(window);
  WebKitUserContentManager *scripts = webkit_web_view_get_user_content_manager(view);
  webkit_user_content_manager_register_script_message_handler(scripts, "eqtxt");
  g_signal_connect(scripts, "script-message-received::eqtxt",
                   G_CALLBACK(on_office_message), NULL);
  /* The page draws the math menu. The WebKit editing menu must not replace it. */
  g_signal_connect(view, "context-menu", G_CALLBACK(hide_webkit_menu), NULL);
  gtk_container_add(GTK_CONTAINER(window), GTK_WIDGET(view));
  if (g_getenv("EQTXT_EDGE_DEBUG"))
    g_signal_connect(view, "load-changed", G_CALLBACK(on_load_changed), NULL);
  webkit_web_view_load_uri(view, uri);
  gtk_widget_show_all(window);
  g_free(uri);
  g_free(data);
  g_free(cache);
}

int main(int argc, char **argv) {
  char **filtered = g_new0(char *, (gsize)argc + 1);
  int kept = 0;
  filtered[kept++] = argv[0];
  for (int i = 1; i < argc; i++) {
    if (g_strcmp0(argv[i], "--chat") == 0) chat_mode = TRUE;
    else filtered[kept++] = argv[i];
  }
  if (chat_mode) {
    int status = open_web_chat();
    g_free(filtered);
    return status;
  }
  GtkApplication *app = gtk_application_new("org.eqtxt.EQtxt", G_APPLICATION_DEFAULT_FLAGS);
  g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
  int status = g_application_run(G_APPLICATION(app), kept, filtered);
  g_object_unref(app);
  g_free(filtered);
  return status;
}
