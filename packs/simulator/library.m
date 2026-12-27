// Puts Shortcuts straight into the library of a simulator, because Shortcuts only imports signed files.
// Runs inside the simulator: xcrun simctl spawn UDID library put DIR | list | show NAME
// It calls Apple's private WorkflowKit, so a new iOS can break it. For tests only.
#import <Foundation/Foundation.h>
#import <objc/message.h>

#define CALL(type, ...) ((type (*)(id, SEL, ##__VA_ARGS__))objc_msgSend)
static id get(id object, NSString *name) { return CALL(id)(object, NSSelectorFromString(name)); }

static NSArray *all(id database) { return get(get(database, @"sortedVisibleWorkflowsByName"), @"descriptors"); }

static BOOL put(id database, NSString *path) {
  NSError *error = nil;
  NSString *name = path.lastPathComponent.stringByDeletingPathExtension;
  for (id old in all(database))
    if ([get(old, @"name") isEqual:name]) CALL(BOOL, id, NSError **)(database, NSSelectorFromString(@"deleteReference:error:"), old, &error);
  id file = CALL(id, id, id, NSError **)([NSClassFromString(@"WFWorkflowFile") alloc], NSSelectorFromString(@"initWithFileData:name:error:"),
                                         [NSData dataWithContentsOfFile:path], name, &error);
  id record = CALL(id, NSError **)(file, NSSelectorFromString(@"recordRepresentationWithError:"), &error);
  if (!record) { printf("failed\t%s\t%s\n", name.UTF8String, error.description.UTF8String); return NO; }
  CALL(void, id)(record, NSSelectorFromString(@"setName:"), name);
  id options = CALL(id, id)([NSClassFromString(@"WFWorkflowCreationOptions") alloc], NSSelectorFromString(@"initWithRecord:"), record);
  id made = CALL(id, id, NSInteger, NSError **)(database, NSSelectorFromString(@"createWorkflowWithOptions:nameCollisionBehavior:error:"), options, 1, &error);
  printf("%s\t%s\n", made ? "saved" : "failed", name.UTF8String);
  return made != nil;
}

int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc < 2) { printf("library put DIR | list | show NAME\n"); return 2; }
    for (NSString *name in @[@"WorkflowKit", @"ActionKit"])
      [[NSBundle bundleWithPath:[NSString stringWithFormat:@"/System/Library/PrivateFrameworks/%@.framework", name]] load];
    NSError *error = nil;
    id database = CALL(id, NSInteger, NSError **)([NSClassFromString(@"WFDatabase") alloc], NSSelectorFromString(@"initWithPersistenceMode:error:"), 0, &error);
    if (!database) { printf("no library: %s\n", error.description.UTF8String); return 1; }
    NSString *command = @(argv[1]);
    BOOL good = YES;
    if ([command isEqual:@"list"]) for (id one in all(database)) printf("%s\n", [get(one, @"name") UTF8String]);
    if ([command isEqual:@"put"]) {
      NSString *folder = @(argv[2]);
      for (NSString *name in [[NSFileManager.defaultManager contentsOfDirectoryAtPath:folder error:nil] sortedArrayUsingSelector:@selector(compare:)])
        if ([name hasSuffix:@".shortcut"]) good = put(database, [folder stringByAppendingPathComponent:name]) && good;
    }
    if ([command isEqual:@"show"]) for (id one in all(database)) if ([get(one, @"name") isEqual:@(argv[2])]) {
      id record = CALL(id, id, NSError **)(database, NSSelectorFromString(@"recordWithDescriptor:error:"), one, &error);
      for (NSString *part in @[@"actions", @"importQuestions"])
        printf("%s\n", [[NSString alloc] initWithData:[NSPropertyListSerialization dataWithPropertyList:get(record, part) format:NSPropertyListXMLFormat_v1_0 options:0 error:nil] encoding:NSUTF8StringEncoding].UTF8String);
    }
    [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:1]];
    return good ? 0 : 1;
  }
}
