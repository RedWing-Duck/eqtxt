if (/^\/chat\/?$/.test(location.pathname)) void import("./single-chat");
else if (/^\/interop\/?$/.test(location.pathname)) void import("./interop");
else void import("./main");
