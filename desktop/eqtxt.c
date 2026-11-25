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
  char *path = g_build_filename(dir, "ui", chat_mode ? "codex-chat.html" : "notepad.html", NULL);
  if (!g_file_test(path, G_FILE_TEST_IS_REGULAR)) {
    g_printerr("EQtxt could not find %s\n", path);
    g_free(path);
    return NULL;
  }
  char *uri = g_filename_to_uri(path, NULL, NULL);
  g_free(path);
  return uri;
}

static WebKitWebView *app_view;
static GtkWindow *app_window;
static const gsize OFFICE_LIMIT = 5000000;
static const gsize CHAT_LIMIT = 200000;
static const guint CHAT_TIMEOUT = 180;

/* Same text as CODEX_INSTRUCTION in src/ai-chat/codex.ts. */
static const char *CODEX_INSTRUCTION =
    "You are a concise math chat assistant. The user may write plain LaTeX. Reply in plain prose with LaTeX math in $...$ or $$...$$ only. Do not use Markdown headings, bold, bullets, code fences, or tables. The app renders the LaTeX. Do not run commands or edit files.";

typedef struct {
  GSubprocess *proc;
  char *dir;
  char *outfile;
  char *user_text;
  guint timer;
  gboolean finished;
  gboolean timed_out;
} ChatTask;

static GQueue chat_memory;
static gboolean chat_busy = FALSE;

static void chat_deliver(gboolean ok, const char *text, const char *error) {
  if (!app_view) return;
  gchar *text_b64 = g_base64_encode((const guchar *)(text ? text : ""), text ? strlen(text) : 0);
  gchar *error_b64 =
      g_base64_encode((const guchar *)(error ? error : ""), error ? strlen(error) : 0);
  char *script = g_strdup_printf(
      "window.eqtxtChatResult&&window.eqtxtChatResult(%s,\"%s\",\"%s\")",
      ok ? "true" : "false", text_b64, error_b64);
  webkit_web_view_run_javascript(app_view, script, NULL, NULL, NULL);
  g_free(script);
  g_free(text_b64);
  g_free(error_b64);
}

static char *codex_binary(void) {
  char *found = g_find_program_in_path("codex");
  if (found) return found;
  return g_build_filename(g_get_home_dir(), ".local", "bin", "codex", NULL);
}

static char *codex_prompt(const char *user) {
  GString *prompt = g_string_new(CODEX_INSTRUCTION);
  g_string_append(prompt, "\n\n");
  for (GList *item = chat_memory.head; item; item = item->next) {
    g_string_append(prompt, item->data);
    g_string_append(prompt, "\n\n");
  }
  g_string_append(prompt, "User:\n");
  g_string_append(prompt, user);
  g_string_append(prompt, "\n");
  return g_string_free(prompt, FALSE);
}

static void remember_turn(const char *role, const char *text) {
  char *line = g_strdup_printf("%s:\n%s", role, text);
  g_queue_push_tail(&chat_memory, line);
  while (g_queue_get_length(&chat_memory) > 6) g_free(g_queue_pop_head(&chat_memory));
}

static char *friendly_codex_error(const char *stderr_text) {
  const char *raw = stderr_text ? stderr_text : "";
  if (g_regex_match_simple(
          "not logged|please log ?in|log in to|unauthori[sz]ed|auth(entication| token)", raw,
          G_REGEX_CASELESS, 0))
    return g_strdup("Codex is not logged in. Run codex login in a terminal, then try again.");
  char *flat = g_strdup(raw);
  for (char *p = flat; *p; p++)
    if (*p == '\n' || *p == '\r') *p = ' ';
  g_strstrip(flat);
  if (!flat[0]) {
    g_free(flat);
    return g_strdup("Codex could not answer.");
  }
  if (strlen(flat) > 240) {
    flat[237] = '.';
    flat[238] = '.';
    flat[239] = '.';
    flat[240] = 0;
  }
  char *message = g_strdup_printf("Codex could not answer. %s", flat);
  g_free(flat);
  return message;
}

static void chat_task_free(ChatTask *task) {
  if (!task) return;
  if (task->timer) g_source_remove(task->timer);
  if (task->outfile) g_unlink(task->outfile);
  if (task->dir) g_rmdir(task->dir);
  g_clear_object(&task->proc);
  g_free(task->dir);
  g_free(task->outfile);
  g_free(task->user_text);
  g_free(task);
}

static void chat_finish(ChatTask *task, gboolean ok, const char *text, const char *error) {
  if (!task || task->finished) return;
  task->finished = TRUE;
  chat_busy = FALSE;
  if (ok && text && text[0]) {
    remember_turn("User", task->user_text);
    remember_turn("Assistant", text);
  }
  chat_deliver(ok, text, error);
  chat_task_free(task);
}

static gboolean chat_timeout(gpointer data) {
  ChatTask *task = data;
  task->timer = 0;
  task->timed_out = TRUE;
  if (!task->finished && task->proc) g_subprocess_force_exit(task->proc);
  return G_SOURCE_REMOVE;
}

static void chat_done(GObject *source, GAsyncResult *result, gpointer data) {
  ChatTask *task = data;
  GSubprocess *proc = G_SUBPROCESS(source);
  char *stdout_buf = NULL;
  char *stderr_buf = NULL;
  GError *error = NULL;
  gboolean waited = g_subprocess_communicate_utf8_finish(proc, result, &stdout_buf, &stderr_buf, &error);
  if (task->finished) {
    g_free(stdout_buf);
    g_free(stderr_buf);
    g_clear_error(&error);
    chat_task_free(task);
    return;
  }
  char *reply = NULL;
  gsize length = 0;
  if (task->timed_out) {
    chat_finish(task, FALSE, NULL, "The reply took too long and was stopped.");
  } else if (waited && g_subprocess_get_successful(proc) &&
             g_file_get_contents(task->outfile, &reply, &length, NULL) && reply && reply[0]) {
    chat_finish(task, TRUE, reply, NULL);
  } else {
    char *message = friendly_codex_error(stderr_buf);
    chat_finish(task, FALSE, NULL, message);
    g_free(message);
  }
  g_free(reply);
  g_free(stdout_buf);
  g_free(stderr_buf);
  g_clear_error(&error);
  (void)length;
}

static void start_chat(const char *user) {
  if (chat_busy) {
    chat_deliver(FALSE, NULL, "Still waiting for the previous reply.");
    return;
  }
  if (!user || !user[0] || strlen(user) > CHAT_LIMIT) {
    chat_deliver(FALSE, NULL, user && user[0] ? "That message is too long." : "Write a message first.");
    return;
  }
  char *bin = codex_binary();
  if (!bin || !g_file_test(bin, G_FILE_TEST_IS_EXECUTABLE)) {
    chat_deliver(FALSE, NULL,
                 "Codex CLI is not installed. Install it and run codex login on this machine.");
    g_free(bin);
    return;
  }
  char *dir_template = g_build_filename(g_get_tmp_dir(), "eqtxt-chat-XXXXXX", NULL);
  if (!g_mkdtemp(dir_template)) {
    chat_deliver(FALSE, NULL, "Could not start a temporary folder for Codex.");
    g_free(dir_template);
    g_free(bin);
    return;
  }
  ChatTask *task = g_new0(ChatTask, 1);
  task->dir = dir_template;
  task->outfile = g_build_filename(task->dir, "reply.txt", NULL);
  task->user_text = g_strdup(user);
  const char *argv[] = {bin,
                        "exec",
                        "--sandbox",
                        "read-only",
                        "--skip-git-repo-check",
                        "--output-last-message",
                        task->outfile,
                        NULL};
  GSubprocessLauncher *launcher = g_subprocess_launcher_new(
      G_SUBPROCESS_FLAGS_STDIN_PIPE | G_SUBPROCESS_FLAGS_STDOUT_PIPE | G_SUBPROCESS_FLAGS_STDERR_PIPE);
  g_subprocess_launcher_set_cwd(launcher, task->dir);
  GError *error = NULL;
  task->proc = g_subprocess_launcher_spawnv(launcher, (const gchar *const *)argv, &error);
  g_object_unref(launcher);
  g_free(bin);
  if (!task->proc) {
    char *message = friendly_codex_error(error ? error->message : NULL);
    g_clear_error(&error);
    chat_deliver(FALSE, NULL, message);
    g_free(message);
    chat_task_free(task);
    return;
  }
  chat_busy = TRUE;
  task->timer = g_timeout_add_seconds(CHAT_TIMEOUT, chat_timeout, task);
  char *prompt = codex_prompt(user);
  g_subprocess_communicate_utf8_async(task->proc, prompt, NULL, chat_done, task);
  g_free(prompt);
}

static void office_result(const char *json) {
  char *script = g_strdup_printf(
      "window.eqtxtOfficeResult&&window.eqtxtOfficeResult(%s)", json);
  webkit_web_view_run_javascript(app_view, script, NULL, NULL, NULL);
  g_free(script);
}

static char *choose_path(const char *title, GtkFileChooserAction action) {
  GtkWidget *dialog = gtk_file_chooser_dialog_new(
      title, app_window, action, "_Cancel", GTK_RESPONSE_CANCEL,
      action == GTK_FILE_CHOOSER_ACTION_SAVE ? "_Save" : "_Open",
      GTK_RESPONSE_ACCEPT, NULL);
  GtkFileFilter *filter = gtk_file_filter_new();
  gtk_file_filter_set_name(filter, "Word document (*.docx)");
  gtk_file_filter_add_pattern(filter, "*.docx");
  gtk_file_chooser_add_filter(GTK_FILE_CHOOSER(dialog), filter);
  if (action == GTK_FILE_CHOOSER_ACTION_SAVE) {
    gtk_file_chooser_set_do_overwrite_confirmation(GTK_FILE_CHOOSER(dialog), TRUE);
    gtk_file_chooser_set_current_name(GTK_FILE_CHOOSER(dialog), "document.docx");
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
  if (chat_mode && g_str_has_prefix(message, "chat:")) {
    start_chat(message + 5);
    g_free(message);
    return;
  }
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
    char *path = choose_path("Open Word document", GTK_FILE_CHOOSER_ACTION_OPEN);
    if (!path) {
      office_result("{\"ok\":false,\"op\":\"open\",\"error\":\"cancelled\"}");
    } else {
      gchar *contents = NULL;
      gsize length = 0;
      GError *error = NULL;
      if (!g_file_get_contents(path, &contents, &length, &error) || length > OFFICE_LIMIT) {
        office_result("{\"ok\":false,\"op\":\"open\",\"error\":\"Could not read that Word file.\"}");
        g_clear_error(&error);
      } else {
        gchar *b64 = g_base64_encode((const guchar *)contents, length);
        char *json = g_strdup_printf("{\"ok\":true,\"op\":\"open\",\"data\":\"%s\"}", b64);
        office_result(json);
        g_free(json);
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
  const char *store = chat_mode ? "eqtxt-chat" : "eqtxt";
  char *data = g_build_filename(g_get_user_data_dir(), store, NULL);
  char *cache = g_build_filename(g_get_user_cache_dir(), store, NULL);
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
  GtkApplication *app = gtk_application_new(
      chat_mode ? "org.eqtxt.EQtxtChat" : "org.eqtxt.EQtxt", G_APPLICATION_DEFAULT_FLAGS);
  g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
  int status = g_application_run(G_APPLICATION(app), kept, filtered);
  g_object_unref(app);
  g_free(filtered);
  return status;
}
