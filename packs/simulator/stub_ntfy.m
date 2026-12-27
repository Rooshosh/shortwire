// Stands in for the ntfy app in a simulator: same bundle id, and all it does is ask to show notifications.
#import <UIKit/UIKit.h>
#import <UserNotifications/UserNotifications.h>

@interface Scene : UIResponder <UIWindowSceneDelegate>
@property (nonatomic) UIWindow *window;
@end

@implementation Scene
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
  self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
  self.window.rootViewController = [UIViewController new];
  [self.window makeKeyAndVisible];
  [UNUserNotificationCenter.currentNotificationCenter requestAuthorizationWithOptions:UNAuthorizationOptionAlert | UNAuthorizationOptionSound
                                                                    completionHandler:^(BOOL granted, NSError *error) {}];
}
@end

@interface App : UIResponder <UIApplicationDelegate>
@end

@implementation App
- (UISceneConfiguration *)application:(UIApplication *)application configurationForConnectingSceneSession:(UISceneSession *)session
                              options:(UISceneConnectionOptions *)options {
  UISceneConfiguration *made = [[UISceneConfiguration alloc] initWithName:nil sessionRole:session.role];
  made.delegateClass = Scene.class;
  return made;
}
@end

int main(int argc, char **argv) {
  @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass(App.class)); }
}
