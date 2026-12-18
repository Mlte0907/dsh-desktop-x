#import <AppKit/AppKit.h>
#include <stdio.h>
#include <stdlib.h>

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    if (argc < 2) {
      fprintf(stderr, "usage: dsh-desktop-x-quit <pid>\n");
      return 2;
    }

    char *end = NULL;
    long value = strtol(argv[1], &end, 10);
    if (end == argv[1] || (end != NULL && *end != '\0') || value <= 1) {
      fprintf(stderr, "invalid pid: %s\n", argv[1]);
      return 2;
    }

    pid_t pid = (pid_t)value;
    NSRunningApplication *application =
        [NSRunningApplication runningApplicationWithProcessIdentifier:pid];
    if (application == nil) {
      fprintf(stderr, "no running application for pid %d\n", (int)pid);
      return 3;
    }

    if (![application terminate]) {
      fprintf(stderr, "the application rejected the termination request (pid %d)\n", (int)pid);
      return 4;
    }

    fprintf(stdout, "termination requested for pid %d\n", (int)pid);
    return 0;
  }
}
