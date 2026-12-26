/* Fedora x86-64's readlink is unavailable on some Android 9 devices. Like
 * Bionic, use the directory-relative interface with the current directory. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

ssize_t readlink(const char *path, char *buffer, size_t size) {
    return readlinkat(AT_FDCWD, path, buffer, size);
}

/* glibc's realpath uses an internal readlink. Resolve the open directory entry
 * through PRoot so the returned path stays in the guest namespace. */
char *realpath(const char *path, char *resolved) {
    const int fd = openat(AT_FDCWD, path, O_PATH | O_CLOEXEC);
    if (fd < 0) return NULL;
    char link[64];
    char result[PATH_MAX];
    snprintf(link, sizeof(link), "/proc/self/fd/%d", fd);
    const ssize_t length = readlinkat(AT_FDCWD, link, result, sizeof(result));
    const int saved = errno;
    close(fd);
    if (length <= 0 || length == PATH_MAX || result[0] != '/') {
        errno = length < 0 ? saved : (length == PATH_MAX ? ENAMETOOLONG : EINVAL);
        return NULL;
    }
    result[length] = '\0';
    if (resolved == NULL) return strdup(result);
    return memcpy(resolved, result, (size_t)length + 1);
}
