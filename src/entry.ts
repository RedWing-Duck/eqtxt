if (/^\/chat\/?$/.test(location.pathname)) void import("./single-chat");
else void import("./main");
