// Minimal declarations of public Apple APIs used by the portable arm64 compile check.
// No implementations, Xcode headers, system libraries, or SDK files are distributed.
#pragma once
#define YES __objc_yes
#define NO __objc_no
#define NULL ((void*)0)
#define nil ((id)0)
typedef _Bool BOOL;
typedef unsigned long NSUInteger;
typedef long NSInteger;
typedef double NSTimeInterval;
typedef struct {struct {double x,y;} origin;struct {double width,height;} size;} CGRect;
typedef struct {double top,left,bottom,right;} UIEdgeInsets;
@class UIScene,UIWindowScene,UISceneSession,WKNavigation;
@protocol UIWindowSceneDelegate @end
typedef NSInteger UIStatusBarStyle,WKNavigationActionPolicy;
typedef NSUInteger UNNotificationPresentationOptions;
enum {
    NSApplicationSupportDirectory=14,NSUserDomainMask=1,NSUTF8StringEncoding=4,
    NSDataWritingAtomic=1,NSDataWritingFileProtectionComplete=0x10000000,
    NSDataWritingFileProtectionCompleteUntilFirstUserAuthentication=0x30000000,
    UIUserInterfaceStyleDark=2,UIViewAutoresizingFlexibleWidth=2,UIViewAutoresizingFlexibleHeight=16,
    UIScrollViewContentInsetAdjustmentNever=2,UIButtonTypeSystem=1,UIControlStateNormal=0,
    UIControlEventTouchUpInside=1<<6,UIStatusBarStyleLightContent=1,
    LAPolicyDeviceOwnerAuthentication=2,WKNavigationActionPolicyAllow=1,WKNavigationActionPolicyCancel=0,
    VNRequestTextRecognitionLevelAccurate=0,UNAuthorizationOptionAlert=4,UNAuthorizationOptionSound=2,
    UNNotificationPresentationOptionBanner=16,UNNotificationPresentationOptionSound=2,
    UIImpactFeedbackStyleLight=0,UIImpactFeedbackStyleMedium=1
};
@class NSString, NSData,NSArray,NSDictionary,NSURL,NSError,UIViewController,UIColor,UIButton,UIImage,NSItemProvider;
typedef NSString *UIActivityType;
@protocol UIApplicationDelegate @end
@protocol UNUserNotificationCenterDelegate @end
@protocol WKScriptMessageHandlerWithReply @end
@protocol WKNavigationDelegate @end
@protocol PHPickerViewControllerDelegate @end
__attribute__((objc_root_class))
@interface NSObject
+ (instancetype)alloc;
+ (instancetype)new;
+ (Class)class;
- (BOOL)isKindOfClass:(Class)c;
@end
@interface NSString:NSObject
+ (instancetype)stringWithFormat:(NSString *)format, ...;
@property(readonly) NSUInteger length;
@property(readonly) NSString *lastPathComponent,*pathExtension;
+ (instancetype)stringWithContentsOfURL:(NSURL *)url encoding:(NSUInteger)enc error:(NSError **)error;
- (BOOL)isEqualToString:(NSString *)s;
- (NSData *)dataUsingEncoding:(NSUInteger)enc;
@end
@interface NSNumber:NSObject
+ (NSNumber *)numberWithBool:(BOOL)x;
+ (NSNumber *)numberWithInt:(int)x;
- (BOOL)boolValue;
- (double)doubleValue;
@end
@interface NSArray<__covariant ObjectType>:NSObject
+ (instancetype)array;
@property(readonly) NSUInteger count;
@property(readonly) ObjectType firstObject;
+ (instancetype)arrayWithObjects:(const id [])objects count:(NSUInteger)n;
- (ObjectType)objectAtIndexedSubscript:(NSUInteger)i;
- (NSString *)componentsJoinedByString:(NSString *)sep;
@end
@interface NSMutableArray:NSArray
+ (instancetype)array;
- (void)addObject:(id)o;
@end
@interface NSDictionary:NSObject
+ (instancetype)dictionary;
+ (instancetype)dictionaryWithObjects:(const id [])objects forKeys:(const id [])keys count:(NSUInteger)count;
- (id)objectForKeyedSubscript:(id)key;
@end
@interface NSURL:NSObject
@property(readonly) NSString *path,*scheme,*host;
@property(readonly) BOOL isFileURL;
@property(readonly) NSURL *URLByDeletingLastPathComponent;
+ (instancetype)fileURLWithPath:(NSString *)path isDirectory:(BOOL)d;
+ (instancetype)URLWithString:(NSString *)s;
- (NSURL *)URLByAppendingPathComponent:(NSString *)s;
- (NSURL *)URLByAppendingPathComponent:(NSString *)s isDirectory:(BOOL)d;
@end
@interface NSDate:NSObject
+ (instancetype)date;
@property(readonly) NSTimeInterval timeIntervalSince1970;
@end
@interface NSUUID:NSObject
+ (instancetype)UUID;
@property(readonly) NSString *UUIDString;
@end
@interface NSData:NSObject
@property(readonly) NSUInteger length;
- (BOOL)writeToURL:(NSURL *)url options:(NSUInteger)opts error:(NSError **)err;
@end
@interface NSFileManager:NSObject
+ (instancetype)defaultManager;
- (NSArray<NSURL *> *)URLsForDirectory:(NSUInteger)d inDomains:(NSUInteger)mask;
- (BOOL)createDirectoryAtURL:(NSURL *)url withIntermediateDirectories:(BOOL)x attributes:(NSDictionary *)att error:(NSError **)err;
- (BOOL)fileExistsAtPath:(NSString *)p;
- (BOOL)removeItemAtURL:(NSURL *)url error:(NSError **)err;
- (NSURL *)containerURLForSecurityApplicationGroupIdentifier:(NSString *)name;
@end
@interface NSBundle:NSObject
+ (instancetype)mainBundle;
@property(readonly) NSURL *bundleURL;
- (id)objectForInfoDictionaryKey:(NSString *)k;
@end
@interface NSOperationQueue:NSObject
@property NSInteger maxConcurrentOperationCount;
+ (instancetype)mainQueue;
- (void)addOperationWithBlock:(void (^)(void))block;
@end
@interface NSUserDefaults:NSObject
+ (instancetype)standardUserDefaults;
- (BOOL)boolForKey:(NSString *)key;
- (void)setBool:(BOOL)v forKey:(NSString *)k;
- (void)removeObjectForKey:(NSString *)k;
@end
@interface NSItemProvider:NSObject
- (id)loadDataRepresentationForTypeIdentifier:(NSString *)type completionHandler:(void (^)(NSData *,NSError *))h;
@end
extern NSString *NSTemporaryDirectory(void);
@interface UIResponder:NSObject @end
@interface UIColor:NSObject
+ (instancetype)blackColor;
+ (instancetype)whiteColor;
@end
@interface UITraitCollection:NSObject
@property(readonly) double displayScale;
@end
@interface UIFontMetrics:NSObject
+ (instancetype)defaultMetrics;
- (double)scaledValueForValue:(double)value compatibleWithTraitCollection:(UITraitCollection *)traits;
@end
extern BOOL UIAccessibilityIsReduceTransparencyEnabled(void);
extern NSString *const UIContentSizeCategoryDidChangeNotification;
extern NSString *const UIAccessibilityReduceTransparencyStatusDidChangeNotification;
@interface UIView:UIResponder
@property(readonly) UITraitCollection *traitCollection;
- (instancetype)initWithFrame:(CGRect)frame;
@property CGRect frame,bounds;
@property(readonly) UIEdgeInsets safeAreaInsets;
@property BOOL opaque,hidden;
@property NSUInteger autoresizingMask;
@property(strong) UIColor *backgroundColor;
- (void)addSubview:(UIView *)view;
@end
@interface UIButton:UIView
+ (instancetype)buttonWithType:(NSInteger)t;
- (void)setTitle:(NSString *)t forState:(NSUInteger)s;
- (void)setTitleColor:(UIColor *)c forState:(NSUInteger)s;
- (void)addTarget:(id)t action:(SEL)a forControlEvents:(NSUInteger)e;
@end
@interface UIPopoverPresentationController:NSObject
@property(strong) UIView *sourceView;
@property CGRect sourceRect;
@end
@interface UIViewController:UIResponder
@property(strong) UIView *view;
@property NSInteger overrideUserInterfaceStyle;
@property(readonly) UIViewController *presentedViewController;
@property(readonly) UIPopoverPresentationController *popoverPresentationController;
- (void)viewDidLoad;
- (void)viewDidLayoutSubviews;
- (void)viewSafeAreaInsetsDidChange;
- (void)presentViewController:(UIViewController *)vc animated:(BOOL)a completion:(void (^)(void))b;
- (void)dismissViewControllerAnimated:(BOOL)a completion:(void (^)(void))b;
@end
@interface UIScene:NSObject @end
@interface UIWindowScene:UIScene @end
@interface UIWindow:UIView
- (instancetype)initWithWindowScene:(UIWindowScene *)s;
@property(strong) UIViewController *rootViewController;
- (void)makeKeyAndVisible;
@end
@interface UIApplication:UIResponder
@property(weak) id delegate;
+ (instancetype)sharedApplication;
- (void)openURL:(NSURL *)u options:(NSDictionary *)d completionHandler:(void (^)(BOOL))h;
@end
extern NSString *const UIApplicationOpenURLOptionUniversalLinksOnly;
extern int UIApplicationMain(int,char **,NSString *,NSString *);
@interface UIActivityViewController:UIViewController
- (instancetype)initWithActivityItems:(NSArray *)items applicationActivities:(NSArray *)apps;
@property(copy) void (^completionWithItemsHandler)(UIActivityType,BOOL,NSArray *,NSError *);
@end
@interface UIImpactFeedbackGenerator:NSObject
- (instancetype)initWithStyle:(NSInteger)s;
- (void)impactOccurred;
@end
@interface UIScrollView:UIView
@property NSInteger contentInsetAdjustmentBehavior;
@property BOOL bounces;
@end
@interface WKContentWorld:NSObject
+ (instancetype)pageWorld;
@end
@interface WKUserContentController:NSObject
- (void)removeScriptMessageHandlerForName:(NSString *)s contentWorld:(WKContentWorld *)w;
- (void)addScriptMessageHandlerWithReply:(id)h contentWorld:(WKContentWorld *)w name:(NSString *)s;
@end
@interface WKWebsiteDataStore:NSObject
+ (instancetype)nonPersistentDataStore;
@end
@interface WKWebViewConfiguration:NSObject
@property(strong) WKWebsiteDataStore *websiteDataStore;
@property(readonly) WKUserContentController *userContentController;
@end
@interface WKWebView:UIView
@property(readonly) WKWebViewConfiguration *configuration;
- (instancetype)initWithFrame:(CGRect)rect configuration:(WKWebViewConfiguration *)config;
@property(weak) id navigationDelegate;
@property BOOL allowsLinkPreview;
@property(readonly) UIScrollView *scrollView;
@property(readonly) NSURL *URL;
- (id)loadFileURL:(NSURL *)url allowingReadAccessToURL:(NSURL *)base;
- (void)evaluateJavaScript:(NSString *)js completionHandler:(void (^)(id,NSError *))h;
@end
@interface WKFrameInfo:NSObject
@property(readonly) BOOL isMainFrame;
@end
@interface WKScriptMessage:NSObject
@property(readonly) id body;
@property(readonly) WKFrameInfo *frameInfo;
@end
@interface NSURLRequest:NSObject
@property(readonly) NSURL *URL;
@end
@interface WKNavigationAction:NSObject
@property(readonly) WKFrameInfo *targetFrame;
@property(readonly) NSURLRequest *request;
@end
@interface LAContext:NSObject
- (void)evaluatePolicy:(NSInteger)p localizedReason:(NSString *)text reply:(void (^)(BOOL,NSError *))r;
- (void)invalidate;
@end
@interface UNNotificationSound:NSObject
+ (instancetype)defaultSound;
@end
@interface UNNotificationContent:NSObject
@property(readonly) NSDictionary *userInfo;
@end
@interface UNMutableNotificationContent:UNNotificationContent
@property(copy) NSString *title,*body;
@property(copy) UNNotificationSound *sound;
@property(copy) NSDictionary *userInfo;
@end
@interface UNTimeIntervalNotificationTrigger:NSObject
+ (instancetype)triggerWithTimeInterval:(NSTimeInterval)t repeats:(BOOL)r;
@end
@interface UNNotificationRequest:NSObject
+ (instancetype)requestWithIdentifier:(NSString *)s content:(UNNotificationContent *)c trigger:(id)trigger;
@property(readonly) UNNotificationContent *content;
@end
@interface UNNotification:NSObject
@property(readonly) UNNotificationRequest *request;
@end
@interface UNNotificationResponse:NSObject
@property(readonly) UNNotification *notification;
@end
@interface UNUserNotificationCenter:NSObject
+ (instancetype)currentNotificationCenter;
@property(weak) id delegate;
- (void)removeAllPendingNotificationRequests;
- (void)removeAllDeliveredNotifications;
- (void)addNotificationRequest:(UNNotificationRequest *)request withCompletionHandler:(void (^)(NSError *))h;
- (void)requestAuthorizationWithOptions:(NSUInteger)opts completionHandler:(void (^)(BOOL,NSError *))h;
@end
@interface PHPickerFilter:NSObject
+ (instancetype)imagesFilter;
@end
enum { PHPickerConfigurationSelectionOrdered=1 };
@interface PHPickerConfiguration:NSObject
@property NSInteger selectionLimit,selection;
@property(copy) PHPickerFilter *filter;
@end
@interface PHPickerViewController:UIViewController
@property(weak) id delegate;
- (instancetype)initWithConfiguration:(PHPickerConfiguration *)c;
@end
@interface PHPickerResult:NSObject
@property(readonly) NSItemProvider *itemProvider;
@end
@interface VNRecognizedText:NSObject
@property(readonly) NSString *string;
@end
@interface VNRecognizedTextObservation:NSObject
- (NSArray<VNRecognizedText *> *)topCandidates:(NSUInteger)n;
@end
@interface VNRecognizeTextRequest:NSObject
@property NSInteger recognitionLevel;
@property(copy) NSArray *recognitionLanguages;
@property BOOL usesLanguageCorrection;
@property(readonly) NSArray *results;
@end
@interface VNImageRequestHandler:NSObject
- (instancetype)initWithData:(NSData *)data options:(NSDictionary *)o;
- (BOOL)performRequests:(NSArray *)rs error:(NSError **)err;
@end

@interface NSSet<__covariant ObjectType>:NSObject
@property(readonly) ObjectType anyObject;
@end
@interface UIOpenURLContext:NSObject
@property(readonly) NSURL *URL;
@end
@interface UISceneConnectionOptions:NSObject
@property(readonly) NSSet<UIOpenURLContext *> *URLContexts;
@property(readonly) UNNotificationResponse *notificationResponse;
@end

@interface NSProcessInfo:NSObject
+ (instancetype)processInfo;
@property(readonly,getter=isLowPowerModeEnabled) BOOL lowPowerModeEnabled;
@end

@interface SFSafariViewController:UIViewController
- (instancetype)initWithURL:(NSURL *)url;
@end

@class NSNotification;
extern NSString *const NSProcessInfoPowerStateDidChangeNotification;
@interface NSNotificationCenter:NSObject
+ (instancetype)defaultCenter;
- (void)addObserver:(id)o selector:(SEL)s name:(NSString *)n object:(id)obj;
- (void)removeObserver:(id)o;
@end

// Syntax test only. The portable package never links any of these symbols.
#ifdef TAKT_GEOMETRY_SYNTAX
#define MAX(a,b) ((a)>(b)?(a):(b))
typedef NSInteger UIVerticalBarEdge;
enum { UIVerticalBarEdgeLeading, UIVerticalBarEdgeTrailing, UIUserInterfaceLayoutDirectionRightToLeft };
extern const CGRect CGRectZero;
extern double CGRectGetMinX(CGRect), CGRectGetMaxX(CGRect), CGRectGetMidY(CGRect);
extern double CGRectGetMinY(CGRect), CGRectGetMaxY(CGRect), CGRectGetWidth(CGRect), CGRectGetHeight(CGRect);
@interface NSArray (Syntax)
- (NSUInteger)countByEnumeratingWithState:(void *)state objects:(id __unsafe_unretained *)objects count:(NSUInteger)count;
@end
@interface UITraitCollection (Syntax)
@property(readonly) UIVerticalBarEdge verticalBarEdge;
@end
@interface UIViewReservedRegionKind:NSObject
+ (instancetype)divisionRegionKind;
+ (instancetype)occlusionRegionKind;
@end
@interface UIViewReservedRegion:NSObject
@property(readonly,getter=isActive) BOOL active;
@property(readonly) UIEdgeInsets margins;
@property(readonly) CGRect frame;
@end
@interface UIView (Syntax)
@property(readonly) NSInteger effectiveUserInterfaceLayoutDirection;
- (void)setNeedsLayout;
- (void)setNeedsUpdateConstraints;
- (void)updateConstraints;
- (NSArray<UIViewReservedRegion *> *)reservedRegionsOfKind:(UIViewReservedRegionKind *)kind;
@end
#endif
