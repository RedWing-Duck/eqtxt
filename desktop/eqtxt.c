#include <gtk/gtk.h>
#include <libgen.h>
#include <limits.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <webkit2/webkit2.h>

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
  /* The page draws the math menu. The WebKit editing menu must not replace it. */
  g_signal_connect(view, "context-menu", G_CALLBACK(hide_webkit_menu), NULL);
  gtk_container_add(GTK_CONTAINER(window), GTK_WIDGET(view));
  webkit_web_view_load_uri(view, uri);
  gtk_widget_show_all(window);
  g_free(uri);
  g_free(data);
  g_free(cache);
}

int main(int argc, char **argv) {
  GtkApplication *app =
      gtk_application_new("org.eqtxt.EQtxt", G_APPLICATION_DEFAULT_FLAGS);
  g_signal_connect(app, "activate", G_CALLBACK(activate), NULL);
  int status = g_application_run(G_APPLICATION(app), argc, argv);
  g_object_unref(app);
  return status;
}
