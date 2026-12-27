/* Load the bundled CPython directly, without a system Python or build-time SDK. */
#define _XOPEN_SOURCE 700
#include <dlfcn.h>
#include <limits.h>
#include <locale.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <wchar.h>

#ifdef __APPLE__
#include <mach-o/dyld.h>
#define PYTHON_LIBRARY "libpython3.12.dylib"
static int show_alert = 1;
#else
/* Exercise the same relocatable layout on Linux during packaging tests. */
#define PYTHON_LIBRARY "libpython3.12.so.1.0"
#endif

static void fail(const char *why) {
    fprintf(stderr, "MacroScope: %s\n", why);
#ifdef __APPLE__
    if (show_alert) {
        execl("/usr/bin/osascript", "osascript", "-e",
              "display alert \"MacroScope\" message "
              "\"无法载入运行环境，请重新完整解压应用。\" as critical",
              (char *)NULL);
    }
#endif
    exit(EXIT_FAILURE);
}

static void resource(char *path, const char *contents, const char *relative) {
    int n = snprintf(path, PATH_MAX, "%s/%s", contents, relative);
    if (n < 0 || n >= PATH_MAX) fail("Application path too long");
    if (access(path, R_OK) != 0) fail(path);
}

int main(int argc, char **argv) {
    char raw[PATH_MAX], binary[PATH_MAX], contents[PATH_MAX];
    char library[PATH_MAX], home[PATH_MAX], script[PATH_MAX];

    setlocale(LC_CTYPE, "");
#ifdef __APPLE__
    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--no-browser") == 0) show_alert = 0;
    }
    uint32_t size = sizeof(raw);
    if (_NSGetExecutablePath(raw, &size) != 0) fail("Cannot locate executable");
#else
    ssize_t size = readlink("/proc/self/exe", raw, sizeof(raw));
    if (size < 0 || (size_t)size >= sizeof(raw)) fail("Cannot locate executable");
    raw[size] = '\0';
#endif
    if (!realpath(raw, binary)) fail("Cannot resolve executable path");
    strcpy(contents, binary);
    /* Strip MacOS/MacroScope from the absolute executable path. */
    for (int i = 0; i < 2; ++i) {
        char *slash = strrchr(contents, '/');
        if (!slash) fail("Missing application directory");
        *slash = '\0';
    }
    resource(library, contents, "Frameworks/" PYTHON_LIBRARY);
    resource(home, contents, "Resources/runtime");
    resource(script, contents, "Resources/dashboard/desktop.py");

    /* Native extension modules also need access to the Python symbols. */
    void *python = dlopen(library, RTLD_NOW | RTLD_GLOBAL);
    if (!python) fail(dlerror());
    wchar_t *(*decode)(const char *, size_t *) = dlsym(python, "Py_DecodeLocale");
    void (*release)(void *) = dlsym(python, "PyMem_RawFree");
    void (*set_home)(const wchar_t *) = dlsym(python, "Py_SetPythonHome");
    int (*run)(int, char **) = dlsym(python, "Py_BytesMain");
    if (!decode || !release || !set_home || !run) fail("Missing CPython 3.12 symbols");
    wchar_t *prefix = decode(home, NULL);
    if (!prefix) fail("Invalid Python home path");
    set_home(prefix);

    /* Isolate imports, keep the signed bundle read-only and flush CLI output. */
    char *fixed[] = {binary, "-I", "-B", "-u", script};
    const int count = (int)(sizeof(fixed) / sizeof(fixed[0]));
    char **args = calloc((size_t)argc + count, sizeof(*args));
    if (!args) fail("Cannot allocate arguments");
    memcpy(args, fixed, sizeof(fixed));
    for (int i = 1; i < argc; ++i) args[count + i - 1] = argv[i];

    int result = run(count + argc - 1, args);
    release(prefix);
    free(args);
    return result;
}
