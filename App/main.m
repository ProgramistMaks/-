// Takt. All diary screens are bundled. School authentication stays in the official app or Safari.
#if defined(TAKT_PORTABLE_BUILD)
#import "../Tools/iOSABI.h"
#else
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <LocalAuthentication/LocalAuthentication.h>
#import <UserNotifications/UserNotifications.h>
#import <PhotosUI/PhotosUI.h>
#import <Vision/Vision.h>
#import <ImageIO/ImageIO.h>
#import <SafariServices/SafariServices.h>
#import "SchoolPaste.h"
#import "SchoolReturn.h"
#import "Opening.h"
#endif

typedef void (^Reply)(id, NSString *);
static NSString *const LockKey=@"TaktDeviceLock1";
static NSString *const Portal=@"https://www.gosuslugi.ru/school/schedule";
static NSURL *DiaryURL(void){
    NSFileManager *fm=NSFileManager.defaultManager;
    NSURL *base=[fm URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask].firstObject;
    if(!base)return nil;
    [fm createDirectoryAtURL:base withIntermediateDirectories:YES attributes:nil error:NULL];
    return [base URLByAppendingPathComponent:@"Takt-v1.json"];
}
static NSURL *GroupURL(void) {
#if TAKT_WIDGET
    NSString *group=[NSBundle.mainBundle objectForInfoDictionaryKey:@"TaktAppGroup"];
    if(!group.length)return nil;
    NSURL *base=[NSFileManager.defaultManager containerURLForSecurityApplicationGroupIdentifier:group];
    return [base URLByAppendingPathComponent:@"Schedule.json"];
#else
    return nil;
#endif
}
static BOOL WriteProtectedFile(NSString *text,NSURL *to,NSUInteger protection){
    if(!text||!to)return NO;
    NSData *bytes=[text dataUsingEncoding:NSUTF8StringEncoding];
    if(!bytes||bytes.length>8388608)return NO;
    return [bytes writeToURL:to options:NSDataWritingAtomic|protection error:NULL];
}
static BOOL Save(NSString *text,NSURL *to){
    return WriteProtectedFile(text,to,NSDataWritingFileProtectionComplete);
}
static void Main(void (^action)(void)){
    [[NSOperationQueue mainQueue] addOperationWithBlock:action];
}
static NSString *WidgetRoute(NSURL *url){
    if(![url.scheme isEqualToString:@"takt-school"])return nil;
    if([url.host isEqualToString:@"tasks"]||[url.host isEqualToString:@"lessons"]||[url.host isEqualToString:@"next"])return url.host;
    return nil;
}
static BOOL Locked(void){return [NSUserDefaults.standardUserDefaults boolForKey:LockKey];}
static BOOL IsString(id v){return [v isKindOfClass:NSString.class];}
static BOOL Equal(id a,NSString *b){return IsString(a)&&[a isEqualToString:b];}
static void ReplyBool(Reply reply,BOOL ok,NSString *error){if(ok)reply(@YES,nil);else reply(nil,error);}
static void SendReminders(NSArray *items){
    UNUserNotificationCenter *center=UNUserNotificationCenter.currentNotificationCenter;
    [center removeAllPendingNotificationRequests];
    if(![items isKindOfClass:NSArray.class])return;
    NSTimeInterval now=NSDate.date.timeIntervalSince1970;
    for(NSUInteger i=0;i<items.count&&i<60;i++){
        NSDictionary *row=items[i];
        if(![row isKindOfClass:NSDictionary.class]||!IsString(row[@"id"])||!IsString(row[@"title"])||
            !IsString(row[@"body"])||![row[@"when"] isKindOfClass:NSNumber.class])continue;
        NSTimeInterval delta=[row[@"when"] doubleValue]/1000.-now;
        if(delta<1||delta>31622400.)continue;
        UNMutableNotificationContent *content=[UNMutableNotificationContent new];
        content.title=row[@"title"];content.body=row[@"body"];
        content.sound=UNNotificationSound.defaultSound;
        content.userInfo=@{@"route":Equal(row[@"route"],@"tasks")?@"tasks":@"lessons"};
        UNTimeIntervalNotificationTrigger *trigger=[UNTimeIntervalNotificationTrigger triggerWithTimeInterval:delta repeats:NO];
        UNNotificationRequest *request=[UNNotificationRequest requestWithIdentifier:row[@"id"] content:content trigger:trigger];
        [center addNotificationRequest:request withCompletionHandler:nil];
    }
}
#if TAKT_WIDGET
extern void TaktReloadWidget(void);
#if defined(TAKT_SMOKE) && TARGET_OS_SIMULATOR
@interface TaktInspection:NSObject
+ (NSDictionary *)collect;
+ (NSData *)sampleScreen;
@end
#endif
@interface TaktBellBridge:NSObject
+ (void)run:(NSString *)command with:(NSString *)text response:(void (^)(NSString *,NSString *))reply;
@end
#endif
#if defined(TAKT_GEOMETRY_SYNTAX) || (defined(__IPHONE_OS_VERSION_MAX_ALLOWED) && __IPHONE_OS_VERSION_MAX_ALLOWED >= 270100)
#define TAKT_DUO_SDK 1
// A fold can become active without a change of window size. UIKit tracks
// reserved regions read inside UIView.updateConstraints. Read coordinates
// again after layout, when the root view's final bounds are available.
@interface TaktSurface : UIView
@end
@implementation TaktSurface
- (void)updateConstraints {
    if (@available(iOS 27.1,*)) {
        (void)[self reservedRegionsOfKind:[UIViewReservedRegionKind divisionRegionKind]];
        (void)[self reservedRegionsOfKind:[UIViewReservedRegionKind occlusionRegionKind]];
        [self setNeedsLayout];
    }
    [super updateConstraints];
}
@end
#endif
@interface TaktController:UIViewController<WKScriptMessageHandlerWithReply,WKNavigationDelegate,PHPickerViewControllerDelegate
#if !defined(TAKT_PORTABLE_BUILD)
    ,SFSafariViewControllerDelegate,UIAdaptivePresentationControllerDelegate,UIDocumentPickerDelegate
#endif
    >
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,strong) NSOperationQueue *fileIO;
@property(nonatomic,strong) NSURL *startURL;
@property(nonatomic,strong) UIView *cover;
#if !defined(TAKT_PORTABLE_BUILD)
@property(nonatomic,strong) TaktOpening *opening;
@property(nonatomic,strong) SFSafariViewController *schoolBrowser;
@property(nonatomic,strong) NSURL *schoolInbox;
@property(nonatomic) BOOL schoolOutside;
@property(nonatomic) BOOL returnReady;
@property(nonatomic) NSUInteger tripNumber;
- (void)sendSchoolReturn;
- (void)openSchoolCopy:(NSURL *)copy;
#endif
@property(nonatomic,strong) LAContext *auth;
@property(nonatomic,copy) Reply scanReply;
@property(nonatomic,copy) NSString *pendingRoute;
@property(nonatomic,copy) NSString *lastGeometry;
@property(nonatomic) BOOL unlocked;
@property(nonatomic) BOOL started;
@property(nonatomic) BOOL inBackground;
@end

@implementation TaktController
#if TAKT_DUO_SDK
- (void)loadView {
    TaktSurface *surface=[[TaktSurface alloc] initWithFrame:CGRectZero];
    self.view=surface;
    [surface setNeedsUpdateConstraints];
}
#endif
- (void)updateGeometry{
    if(!self.started||!self.web.URL)return;
    UIEdgeInsets safe=self.view.safeAreaInsets;
    CGRect frame={{0,0},{0,0}};
    UIEdgeInsets margin={0,0,0,0};
    NSInteger side=0;
    double barTop=0,barBottom=0;
#if TAKT_DUO_SDK
    if(@available(iOS 27.1,*)){
        UIVerticalBarEdge edge=self.view.traitCollection.verticalBarEdge;
        if(edge==UIVerticalBarEdgeLeading)side=-1;
        if(edge==UIVerticalBarEdgeTrailing)side=1;
        if(self.view.effectiveUserInterfaceLayoutDirection==UIUserInterfaceLayoutDirectionRightToLeft)side=-side;
        UIViewReservedRegion *fold=[self.view reservedRegionsOfKind:[UIViewReservedRegionKind divisionRegionKind]].firstObject;
        if(fold&&fold.isActive){frame=fold.frame;margin=fold.margins;}
        CGRect bounds=self.view.bounds;
        for(UIViewReservedRegion *region in [self.view reservedRegionsOfKind:[UIViewReservedRegionKind occlusionRegionKind]]){
            CGRect r=region.frame;
            UIEdgeInsets inset=region.margins;
            BOOL hitsLeft=CGRectGetMinX(r)-inset.left<80;
            BOOL hitsRight=CGRectGetMaxX(r)+inset.right>CGRectGetWidth(bounds)-80;
            BOOL onBar=(side>0&&hitsRight)||(side<0&&hitsLeft);
            if(onBar){
                if(CGRectGetMidY(r)<CGRectGetMidY(bounds))barTop=MAX(barTop,CGRectGetMaxY(r)+inset.bottom);
                else barBottom=MAX(barBottom,CGRectGetHeight(bounds)-CGRectGetMinY(r)+inset.top);
            }
            if(CGRectGetMinY(r)<12&&!onBar)safe.top=MAX(safe.top,CGRectGetMaxY(r)+inset.bottom);
        }
    }
#endif
    NSInteger textScale=(NSInteger)(.5+[UIFontMetrics.defaultMetrics scaledValueForValue:100
                                                         compatibleWithTraitCollection:self.view.traitCollection]);
    BOOL opaque=UIAccessibilityIsReduceTransparencyEnabled();
    NSInteger scale=(NSInteger)(.5+100*self.view.traitCollection.displayScale);
    // Integer coordinates avoid locale-dependent formatting in JavaScript.
    NSString *geometry=[NSString stringWithFormat:
        @"window.taktGeometry?.({w:%ld,h:%ld,side:%ld,safe:[%ld,%ld,%ld,%ld],fold:[%ld,%ld,%ld,%ld],bar:[%ld,%ld],type:%ld,opaque:%ld,scale100:%ld})",
        (long)self.view.bounds.size.width,(long)self.view.bounds.size.height,(long)side,
        (long)(safe.top+.99),(long)(safe.right+.99),(long)(safe.bottom+.99),(long)(safe.left+.99),
        (long)(frame.origin.x-margin.left),(long)(frame.origin.y-margin.top),
        (long)(frame.size.width+margin.left+margin.right+.99),(long)(frame.size.height+margin.top+margin.bottom+.99),
        (long)(barTop+.99),(long)(barBottom+.99),(long)textScale,(long)opaque,(long)scale];
    if([self.lastGeometry isEqualToString:geometry])return;
    self.lastGeometry=geometry;
    [self.web evaluateJavaScript:geometry completionHandler:nil];
}
- (void)viewDidLayoutSubviews{
    [super viewDidLayoutSubviews];
    [self updateGeometry];
}
- (void)viewSafeAreaInsetsDidChange{
    [super viewSafeAreaInsetsDidChange];
    [self updateGeometry];
}
#if !defined(TAKT_PORTABLE_BUILD)
- (void)showOpening {
    [self.opening removeFromSuperview];
    TaktOpening *opening=[[TaktOpening alloc] initWithFrame:self.view.bounds];
    [opening.retry addTarget:self action:@selector(retryOpening) forControlEvents:UIControlEventTouchUpInside];
    self.opening=opening;
    [self.view insertSubview:opening belowSubview:self.cover];
    __weak TaktOpening *pending=opening;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,15*NSEC_PER_SEC),dispatch_get_main_queue(),^{
        [pending allowRetry];
    });
}
- (void)retryOpening {
    if(!self.unlocked||self.inBackground||!self.opening)return;
    self.started=NO;
    [self reveal];
}
- (void)acceptFirstFrame:(WKWebView *)webView {
    TaktOpening *panel=self.opening;
    if(!panel)return;
    // The local documents also draw a recovery view on a storage error. Either
    // view is ready once the first child exists and a render pass has occurred.
    NSString *paint=@"const root=document.getElementById('main');if(!root)return false;"
        "if(!root.childElementCount)await new Promise(resolve=>{"
        "const edits=new MutationObserver(()=>{if(root.childElementCount){edits.disconnect();resolve();}});"
        "edits.observe(root,{childList:true});});"
        "await new Promise(resolve=>{const fallback=setTimeout(resolve,700);"
        "requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(fallback);resolve();}));});"
        "return true;";
    __weak TaktController *weakSelf=self;
    [webView callAsyncJavaScript:paint arguments:@{} inFrame:nil inContentWorld:WKContentWorld.defaultClientWorld
              completionHandler:^(id painted,NSError *error){
        TaktController *owner=weakSelf;
        if(!owner||owner.opening!=panel)return;
        if(error||![painted boolValue]){[panel allowRetry];return;}
        owner.opening=nil;
        if(UIAccessibilityIsReduceMotionEnabled()||NSProcessInfo.processInfo.isLowPowerModeEnabled){
            [panel removeFromSuperview];return;
        }
        panel.userInteractionEnabled=NO;
        [UIView animateWithDuration:.18 delay:0 options:UIViewAnimationOptionCurveEaseOut
                  animations:^{panel.alpha=0;}
                  completion:^(BOOL done){[panel removeFromSuperview];}];
    }];
}
- (void)webView:(WKWebView *)webView didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if(error.code!=NSURLErrorCancelled)[self.opening allowRetry];
}
- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if(error.code!=NSURLErrorCancelled)[self.opening allowRetry];
}
#endif
- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation{
    self.lastGeometry=nil;
    [self updateGeometry];
#if !defined(TAKT_PORTABLE_BUILD)
    [self acceptFirstFrame:webView];
#endif
}

- (void)readingOptionsChanged:(NSNotification *)notification {
    Main(^{[self updateGeometry];});
}
- (void)powerStateChanged:(NSNotification *)notification {
    Main(^{
        if(!self.inBackground&&self.unlocked&&self.web.URL){
            NSString *js=NSProcessInfo.processInfo.isLowPowerModeEnabled
                ? @"window.Takt?.motion?.setLowPower(true)" : @"window.Takt?.motion?.setLowPower(false)";
            [self.web evaluateJavaScript:js completionHandler:nil];
        }
    });
}
- (void)dealloc {
    [NSNotificationCenter.defaultCenter removeObserver:self];
}
- (void)viewDidLoad{
    [super viewDidLoad];
    self.fileIO=[NSOperationQueue new];
    self.fileIO.maxConcurrentOperationCount=1;
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(powerStateChanged:)
                                             name:NSProcessInfoPowerStateDidChangeNotification object:nil];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(readingOptionsChanged:)
                                             name:UIContentSizeCategoryDidChangeNotification object:nil];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(readingOptionsChanged:)
                                             name:UIAccessibilityReduceTransparencyStatusDidChangeNotification object:nil];
    self.view.backgroundColor=UIColor.blackColor;
    self.overrideUserInterfaceStyle=UIUserInterfaceStyleDark;
    NSURL *directory=[NSBundle.mainBundle.bundleURL URLByAppendingPathComponent:@"Web" isDirectory:YES];
    self.startURL=[directory URLByAppendingPathComponent:@"index.html"];
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    config.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
    [config.userContentController addScriptMessageHandlerWithReply:self contentWorld:WKContentWorld.pageWorld name:@"takt"];
    self.web=[[WKWebView alloc] initWithFrame:self.view.bounds configuration:config];
    self.web.autoresizingMask=UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;
    self.web.navigationDelegate=self;
    self.web.opaque=NO;
    self.web.backgroundColor=UIColor.blackColor;
    self.web.scrollView.contentInsetAdjustmentBehavior=UIScrollViewContentInsetAdjustmentNever;
    self.web.scrollView.bounces=NO;
    self.web.allowsLinkPreview=NO;
    [self.view addSubview:self.web];
    self.cover=[[UIView alloc] initWithFrame:self.view.bounds];
    self.cover.autoresizingMask=self.web.autoresizingMask;
    self.cover.backgroundColor=UIColor.blackColor;
    UIButton *button=[UIButton buttonWithType:UIButtonTypeSystem];
    [button setTitle:@"Открыть Такт" forState:UIControlStateNormal];
    [button setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];
    button.frame=self.cover.bounds;button.autoresizingMask=self.web.autoresizingMask;
    [button addTarget:self action:@selector(activate) forControlEvents:UIControlEventTouchUpInside];
    [self.cover addSubview:button];[self.view addSubview:self.cover];
}
- (UIStatusBarStyle)preferredStatusBarStyle{return UIStatusBarStyleLightContent;}
- (void)reveal{
    if(self.inBackground)return;
    self.unlocked=YES;
    self.cover.hidden=YES;
    if(!self.started){
        self.started=YES;
#if !defined(TAKT_PORTABLE_BUILD)
        [self showOpening];
#endif
        [self.web loadFileURL:self.startURL allowingReadAccessToURL:self.startURL.URLByDeletingLastPathComponent];
    }else{
        [self.web evaluateJavaScript:NSProcessInfo.processInfo.isLowPowerModeEnabled?@"window.taktResume?.(true)":@"window.taktResume?.(false)" completionHandler:nil];
        [self updateGeometry];
        [self go:self.pendingRoute];
#if !defined(TAKT_PORTABLE_BUILD)
        [self sendSchoolReturn];
#endif
    }
}
- (void)go:(NSString *)route{
    if(!Equal(route,@"tasks")&&!Equal(route,@"lessons")&&!Equal(route,@"next"))return;
    self.pendingRoute=route;
    if(self.unlocked&&self.web.URL){
        NSString *code=Equal(route,@"tasks")?@"window.taktRoute?.('tasks')":Equal(route,@"next")?@"window.taktRoute?.('next')":@"window.taktRoute?.('lessons')";
        [self.web evaluateJavaScript:code completionHandler:nil];self.pendingRoute=nil;
    }
}
- (void)mask{
    self.cover.hidden=NO;
}
- (void)suspend{
#if !defined(TAKT_PORTABLE_BUILD)
    // An interruption (Face ID, Control Centre, system picker) is not a trip.
    if(self.schoolOutside && HasSchoolTrip()) self.returnReady=YES;
#endif
    self.inBackground=YES;
    self.unlocked=NO;
    [self mask];
    [self.auth invalidate];
}
- (void)activate{
    self.inBackground=NO;
    if(self.auth)return;
    if(self.unlocked||!Locked()){[self reveal];return;}
    LAContext *context=[LAContext new];self.auth=context;
    [context evaluatePolicy:LAPolicyDeviceOwnerAuthentication localizedReason:@"Открой свой дневник" reply:^(BOOL ok,NSError *error){
        Main(^{
            self.auth=nil;
            if(ok&&!self.inBackground)[self reveal];
            else [self mask];
        });
    }];
}
- (void)changeLock:(BOOL)enable reply:(Reply)reply{
    if(self.auth){reply(nil,@"Подожди завершения проверки.");return;}
    LAContext *c=[LAContext new];self.auth=c;
    [c evaluatePolicy:LAPolicyDeviceOwnerAuthentication localizedReason:enable?@"Включи защиту дневника":@"Отключи защиту дневника" reply:^(BOOL ok,NSError *error){
        Main(^{
            self.auth=nil;
            if(ok&&self.unlocked&&!self.inBackground){
                [NSUserDefaults.standardUserDefaults setBool:enable forKey:LockKey];
                reply(@(enable),nil);
            }else reply(nil,@"Не удалось подтвердить действие. Проверь код-пароль iPhone.");
            if(self.unlocked&&!self.inBackground)self.cover.hidden=YES;
        });
    }];
}
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))handler{
    NSURL *url=action.request.URL;
    BOOL allowed=action.targetFrame.isMainFrame&&url.isFileURL&&[url.path isEqualToString:self.startURL.path];
    handler(allowed?WKNavigationActionPolicyAllow:WKNavigationActionPolicyCancel);
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView{
    self.started=NO;
    if(self.unlocked&&!self.inBackground)[self reveal];
}
- (void)share:(NSDictionary *)data reply:(Reply)reply {
    NSString *name=data[@"filename"],*text=data[@"text"];
    if(!IsString(name)||!IsString(text)||![name isEqualToString:name.lastPathComponent]||
        !(Equal(name.pathExtension,@"ics")||Equal(name.pathExtension,@"json")||Equal(name.pathExtension,@"js"))){
        reply(nil,@"Некорректное имя файла.");return;
    }
    NSURL *tmp=[[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES] URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
    [NSFileManager.defaultManager createDirectoryAtURL:tmp withIntermediateDirectories:YES attributes:nil error:NULL];
    NSURL *out=[tmp URLByAppendingPathComponent:name];
    if(!Save(text,out)){reply(nil,@"Не удалось создать файл.");return;}
    UIActivityViewController *vc=[[UIActivityViewController alloc] initWithActivityItems:@[out] applicationActivities:nil];
    vc.completionWithItemsHandler=^(UIActivityType type,BOOL ok,NSArray *returned,NSError *error){
        [NSFileManager.defaultManager removeItemAtURL:tmp error:NULL];
    };
    vc.popoverPresentationController.sourceView=self.view;
    vc.popoverPresentationController.sourceRect=self.view.bounds;
    [self presentViewController:vc animated:YES completion:^{reply(@YES,nil);}];
}
- (void)scan:(BOOL)batch reply:(Reply)reply{
    if(self.scanReply||self.presentedViewController){reply(nil,@"Закрой открытое окно перед выбором снимков.");return;}
    self.scanReply=reply;
    PHPickerConfiguration *config=[PHPickerConfiguration new];
    config.selectionLimit=batch?7:1;
    if(batch)config.selection=PHPickerConfigurationSelectionOrdered;
    config.filter=PHPickerFilter.imagesFilter;
    PHPickerViewController *picker=[[PHPickerViewController alloc] initWithConfiguration:config];picker.delegate=self;
    [self presentViewController:picker animated:YES completion:nil];
}
static NSString *RecognizeText(NSData *bytes){
    if(!bytes||bytes.length>24000000)return nil;
    VNRecognizeTextRequest *request=[VNRecognizeTextRequest new];
    request.recognitionLevel=VNRequestTextRecognitionLevelAccurate;
    request.recognitionLanguages=@[@"ru-RU",@"en-US"];
    request.usesLanguageCorrection=YES;
#if TARGET_OS_SIMULATOR
    request.usesCPUOnly=YES;
#endif
#if defined(TAKT_PORTABLE_BUILD)
    VNImageRequestHandler *handler=[[VNImageRequestHandler alloc] initWithData:bytes options:[NSDictionary dictionary]];
#else
    // Keep an entire Duo screenshot sharp, apply the image orientation and
    // bound decoded memory even if a large camera photo is selected.
    NSDictionary *sourceOptions=@{(__bridge NSString *)kCGImageSourceShouldCache:@NO};
    CGImageSourceRef source=CGImageSourceCreateWithData((__bridge CFDataRef)bytes,(__bridge CFDictionaryRef)sourceOptions);
    if(!source)return nil;
    NSDictionary *decodeOptions=@{
        (__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways:@YES,
        (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform:@YES,
        (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize:@3200,
        (__bridge NSString *)kCGImageSourceShouldCacheImmediately:@YES
    };
    CGImageRef image=CGImageSourceCreateThumbnailAtIndex(source,0,(__bridge CFDictionaryRef)decodeOptions);
    CFRelease(source);
    if(!image)return nil;
    VNImageRequestHandler *handler=[[VNImageRequestHandler alloc] initWithCGImage:image options:@{}];
    CGImageRelease(image);
#endif
    if(![handler performRequests:@[request] error:NULL])return nil;
    NSMutableArray *lines=[NSMutableArray array];
    NSArray *items=request.results;
    if(items.count>1500)return nil;
    for(NSUInteger i=0;i<items.count;i++){
        VNRecognizedTextObservation *observation=items[i];
        VNRecognizedText *candidate=[observation topCandidates:1].firstObject;
        if(candidate.string.length)[lines addObject:candidate.string];
    }
    return [lines componentsJoinedByString:@"\n"];
}
- (void)readScreens:(NSArray<NSItemProvider *> *)results at:(NSUInteger)i pages:(NSMutableArray *)pages{
    Reply reply=self.scanReply;
    if(!reply)return;
    if(!self.unlocked||self.inBackground){
        self.scanReply=nil;reply(nil,@"Сначала открой дневник.");return;
    }
    if(i>=results.count){
        self.scanReply=nil;
        NSString *text=[pages componentsJoinedByString:@"\n\n— Следующий документ —\n\n"];
        if(text.length>200000)reply(nil,@"Выбери меньше снимков за один раз.");
        else reply(text,nil);
        return;
    }
    // Read one selected image at a time. Never persist the original screenshot.
    NSItemProvider *provider=results[i];
#if !defined(TAKT_PORTABLE_BUILD)
    if(![provider hasItemConformingToTypeIdentifier:@"public.image"]){
        if(![provider canLoadObjectOfClass:NSString.class]){
            self.scanReply=nil;reply(nil,@"Скопируй снимок или текст из дневника.");return;
        }
        [provider loadObjectOfClass:NSString.class completionHandler:^(id<NSItemProviderReading> value,NSError *error){
            Main(^{
                NSString *text=[(id)value isKindOfClass:NSString.class]?(NSString *)value:nil;
                if(!text.length||text.length>200000){
                    self.scanReply=nil;
                    reply(nil,@"Вставь фрагмент до 200 000 символов.");
                    return;
                }
                [pages addObject:text];
                [self readScreens:results at:i+1 pages:pages];
            });
        }];
        return;
    }
#endif
#if !defined(TAKT_PORTABLE_BUILD)
    NSString *progress=[NSString stringWithFormat:@"window.taktSchoolReading?.(%lu,%lu)",
                        (unsigned long)(i+1),(unsigned long)results.count];
    [self.web evaluateJavaScript:progress completionHandler:nil];
#endif
    [provider loadDataRepresentationForTypeIdentifier:@"public.image" completionHandler:^(NSData *bytes,NSError *error){
        @autoreleasepool {
            NSString *text=RecognizeText(bytes);
            Main(^{
                if(!text.length){
                    self.scanReply=nil;
                    reply(nil,[NSString stringWithFormat:@"Не удалось прочитать снимок %lu. Выбери чёткое изображение до 24 МБ.",(unsigned long)(i+1)]);
                    return;
                }
                [pages addObject:text];
                [self readScreens:results at:i+1 pages:pages];
            });
        }
    }];
}
- (void)picker:(PHPickerViewController *)picker didFinishPicking:(NSArray<PHPickerResult *> *)results{
    [picker dismissViewControllerAnimated:YES completion:^{
        NSMutableArray *items=[NSMutableArray array];
        for(NSUInteger i=0;i<results.count;i++)[items addObject:results[i].itemProvider];
        [self readScreens:items at:0 pages:[NSMutableArray array]];
    }];
}
#if !defined(TAKT_PORTABLE_BUILD)
- (void)clearSchoolTrip {
    self.tripNumber++;
    self.schoolOutside=NO;
    self.returnReady=NO;
    ForgetSchoolTrip();
}
- (void)sendSchoolReturn {
    if(!self.returnReady||self.inBackground||!self.unlocked||!self.web.URL||self.schoolBrowser)return;
    if(self.presentedViewController||self.scanReply)return;
    // The local page pulls a single-use ticket after its own state is ready.
    // No attachment, URL or variable string is interpolated into JS.
    [self.web evaluateJavaScript:@"window.taktSchoolReturn?.()" completionHandler:nil];
}
- (void)finishSchoolBrowser:(SFSafariViewController *)browser {
    if(!browser||browser!=self.schoolBrowser)return;
    self.schoolBrowser=nil;
    self.returnReady=self.schoolInbox!=nil||HasSchoolTrip();
    if(self.presentedViewController==browser){
        if(browser.isBeingDismissed&&browser.transitionCoordinator){
            [browser.transitionCoordinator animateAlongsideTransition:nil completion:^(id<UIViewControllerTransitionCoordinatorContext> c){
                Main(^{[self sendSchoolReturn];});
            }];
        }else [browser dismissViewControllerAnimated:YES completion:^{[self sendSchoolReturn];}];
    }else [self sendSchoolReturn];
}
- (void)safariViewControllerDidFinish:(SFSafariViewController *)controller {
    [self finishSchoolBrowser:controller];
}
- (void)presentationControllerDidDismiss:(UIPresentationController *)controller {
    if(controller.presentedViewController==self.schoolBrowser)[self finishSchoolBrowser:self.schoolBrowser];
}
- (void)viewDidAppear:(BOOL)animated {
    [super viewDidAppear:animated];
    if(self.schoolBrowser&&!self.presentedViewController&&self.schoolBrowser.presentingViewController==nil){
        [self finishSchoolBrowser:self.schoolBrowser];
    }else [self sendSchoolReturn];
}
- (void)openSchoolCopy:(NSURL *)copy {
    // iOS supplies an app-private copy when opening in place is disabled.
    // Only that copy can be consumed. Never open a path from another app or JS.
    if(!SchoolInboxFile(copy))return;
    if(self.schoolInbox&&![copy isEqual:self.schoolInbox]&&SchoolInboxFile(self.schoolInbox)){
        [NSFileManager.defaultManager removeItemAtURL:self.schoolInbox error:NULL];
    }
    self.schoolInbox=copy;
    ForgetSchoolTrip();
    self.returnReady=YES;
    [self sendSchoolReturn];
}
- (void)readSchoolCopy:(NSURL *)copy inbox:(BOOL)inbox reply:(Reply)reply {
    [self.fileIO addOperationWithBlock:^{
        @autoreleasepool {
            NSString *ext=SchoolExtension(copy);
            BOOL image=SchoolImageExtension(ext);
            BOOL allowed=!inbox||SchoolInboxFile(copy);
            NSData *bytes=allowed?ReadSchoolCopy(copy,image):nil;
            if(allowed&&inbox)[NSFileManager.defaultManager removeItemAtURL:copy error:NULL];
            NSString *value=image?RecognizeText(bytes):[bytes base64EncodedStringWithOptions:0];
            NSString *type=image?@"image":([ext isEqual:@"ics"]?@"calendar":@"table");
            Main(^{
                if(!self.unlocked||self.inBackground){
                    reply(nil,@"Открой дневник и выбери файл снова.");return;
                }
                if(!value.length){
                    reply(nil,image?@"Не вижу текста на снимке. Выбери чёткое изображение до 24 МБ.":
                          @"Не удалось прочитать файл. Выбери CSV, TSV, TXT или ICS до 2 МБ.");return;
                }
                reply(@{@"type":type,@"value":value},nil);
            });
        }
    }];
}
- (void)takeSchoolReturn:(Reply)reply {
    if(!self.returnReady||self.schoolBrowser||self.presentedViewController||self.inBackground){
        reply(@{},nil);return;
    }
    self.returnReady=NO;
    self.schoolOutside=NO;
    self.tripNumber++;
    NSString *mode=TakeSchoolTrip();
    if(self.schoolInbox){
        NSURL *copy=self.schoolInbox;self.schoolInbox=nil;
        [self readSchoolCopy:copy inbox:YES reply:reply];return;
    }
    reply(mode.length?@{@"mode":mode}:@{},nil);
}
- (void)chooseSchoolFile:(Reply)reply {
    if(self.scanReply||self.presentedViewController||self.inBackground){
        reply(nil,@"Закрой открытое окно перед выбором файла.");return;
    }
    UIDocumentPickerViewController *picker=[[UIDocumentPickerViewController alloc] initForOpeningContentTypes:SchoolTextTypes() asCopy:YES];
    picker.allowsMultipleSelection=NO;
    picker.delegate=self;
    self.scanReply=reply;
    [self presentViewController:picker animated:YES completion:nil];
}
- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller {
    Reply reply=self.scanReply;self.scanReply=nil;
    if(reply)reply(@{},nil);
}
- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
    Reply reply=self.scanReply;self.scanReply=nil;
    if(!reply)return;
    if(!urls.firstObject){reply(@{},nil);return;}
    [self readSchoolCopy:urls.firstObject inbox:NO reply:reply];
}
- (void)pasteSchool:(NSDictionary *)request reply:(Reply)reply {
    if(self.scanReply||self.presentedViewController||self.inBackground){
        reply(nil,@"Закрой открытое окно перед вставкой.");return;
    }
    TaktSchoolPaste *panel=[TaktSchoolPaste new];
    NSString *hex=request[@"accent"];
    if(IsString(hex)&&hex.length==7&&[hex hasPrefix:@"#"]){
        NSScanner *scanner=[NSScanner scannerWithString:[hex substringFromIndex:1]];
        unsigned rgb=0;
        if([scanner scanHexInt:&rgb]&&scanner.isAtEnd){
            panel.accent=[UIColor colorWithRed:(rgb>>16)/255.0 green:((rgb>>8)&255)/255.0 blue:(rgb&255)/255.0 alpha:1];
        }
    }
    self.scanReply=reply;
    __weak TaktController *owner=self;
    panel.completion=^(NSArray<NSItemProvider *> *providers, NSString *error){
        TaktController *root=owner;
        if(!root)return;
        if(error||!providers.count){
            root.scanReply=nil;reply(error?nil:@"",error);return;
        }
        [root readScreens:providers at:0 pages:[NSMutableArray array]];
    };
    panel.modalPresentationStyle=UIModalPresentationPageSheet;
    UISheetPresentationController *sheet=panel.sheetPresentationController;
    sheet.detents=@[UISheetPresentationControllerDetent.mediumDetent,UISheetPresentationControllerDetent.largeDetent];
    sheet.prefersGrabberVisible=YES;sheet.preferredCornerRadius=28;sheet.delegate=panel;
    [self presentViewController:panel animated:YES completion:^{
#if defined(TAKT_SMOKE) && TARGET_OS_SIMULATOR
        if(Equal(request[@"action"],@"pasteFixture")){
            // Exercise the real paste target and asynchronous NSItemProvider without a system clipboard read.
            NSItemProvider *provider=[[NSItemProvider alloc] initWithObject:@"География\nДЗ: Карта"];
            [panel pasteItemProviders:@[provider]];
        }
#endif
    }];
}
#endif
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message replyHandler:(Reply)reply{
    NSDictionary *d=message.body;
    if(!self.unlocked||!message.frameInfo.isMainFrame||![d isKindOfClass:NSDictionary.class]||
       !self.web.URL.isFileURL||![self.web.URL.path isEqualToString:self.startURL.path]){
        reply(nil,@"Открой дневник на устройстве.");return;
    }
    NSString *action=d[@"action"];
#if defined(TAKT_SMOKE) && TARGET_OS_SIMULATOR
    // Compiled exclusively into the disposable, isolated CI simulator.
    if(Equal(action,@"inspectOpening")){
        BOOL cleared=self.opening==nil;
        for(UIView *v in self.view.subviews)if([v isKindOfClass:TaktOpening.class])cleared=NO;
        reply(@(cleared),nil);return;
    }
    if(Equal(action,@"pasteFixture")){[self pasteSchool:d reply:reply];return;}
    if(Equal(action,@"sizeFixture")){
        // Resize the same real WKWebView, not the physical device. No synthetic
        // geometry enters a release or the separate native orientation test.
        NSString *size=d[@"size"];
        if(Equal(size,@"restore")){
            self.web.frame=self.view.bounds;
            self.web.autoresizingMask=UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;
            self.lastGeometry=nil;
            [self updateGeometry];
        }else if(Equal(size,@"wide")||Equal(size,@"tall")){
            self.web.autoresizingMask=UIViewAutoresizingNone;
            self.web.frame=Equal(size,@"wide")?CGRectMake(0,0,951,669):CGRectMake(0,0,669,951);
        }else{reply(nil,@"Unknown test geometry");return;}
        [self.web layoutIfNeeded];
        reply(@YES,nil);return;
    }
    if(Equal(action,@"poseMode")){
        reply(@([NSProcessInfo.processInfo.arguments containsObject:@"-TaktPositions"]),nil);
        return;
    }
    if(Equal(action,@"poseReport")){
        NSURL *file=[DiaryURL().URLByDeletingLastPathComponent URLByAppendingPathComponent:@"Takt-positions.json"];
        ReplyBool(reply,IsString(d[@"payload"]) && Save(d[@"payload"],file),@"Hinge report not saved");
        return;
    }
    if(Equal(action,@"report")){
        NSURL *file=[DiaryURL().URLByDeletingLastPathComponent URLByAppendingPathComponent:@"Takt-smoke.json"];
        ReplyBool(reply,IsString(d[@"payload"]) && Save(d[@"payload"],file),@"CI report not saved");
        return;
    }
#if TAKT_WIDGET
    if(Equal(action,@"schoolCopyFixture")){
        // Create a synthetic Inbox copy on a new CI simulator only. Route it
        // through the same confined importer used by an Open In… delivery.
        NSURL *documents=[NSFileManager.defaultManager URLsForDirectory:NSDocumentDirectory inDomains:NSUserDomainMask].firstObject;
        NSURL *box=[documents URLByAppendingPathComponent:@"Inbox" isDirectory:YES];
        [NSFileManager.defaultManager createDirectoryAtURL:box withIntermediateDirectories:YES attributes:nil error:NULL];
        BOOL table=[d[@"table"] boolValue];
        NSURL *copy=[box URLByAppendingPathComponent:table?@"TaktSample.csv":@"TaktScreen.png"];
        NSData *bytes=table?[@"Время;Предмет;ДЗ;Оценка;Вес\n08:30–09:15;Физика;Глава 2;5;2" dataUsingEncoding:NSUTF8StringEncoding]:[TaktInspection sampleScreen];
        if(![bytes writeToURL:copy atomically:YES]||!SchoolInboxFile(copy)||SchoolInboxFile(DiaryURL())){
            reply(nil,@"Failed to isolate the test copy");return;
        }
        [self openSchoolCopy:copy];
        reply(@YES,nil);return;
    }
    if(Equal(action,@"ocrFixture")){
        NSData *bytes=[TaktInspection sampleScreen];
        [self.fileIO addOperationWithBlock:^{
            VNRecognizeTextRequest *tester=[VNRecognizeTextRequest new];
            tester.recognitionLevel=VNRequestTextRecognitionLevelAccurate;
            NSArray *languages=[tester supportedRecognitionLanguagesAndReturnError:NULL];
            BOOL supportsRU=[languages containsObject:@"ru-RU"]||[languages containsObject:@"ru"];
            NSString *text=RecognizeText(bytes);
            Main(^{reply(@{@"support":@(supportsRU),@"text":text?:@"",@"languages":languages?:@[]},nil);});
        }];
        return;
    }
    if(Equal(action,@"nativeChecks")){
        reply([TaktInspection collect],nil);return;
    }
#endif
    if(Equal(action,@"inspectProjection")){
        NSString *text=GroupURL()?[NSString stringWithContentsOfURL:GroupURL() encoding:NSUTF8StringEncoding error:NULL]:nil;
        reply(text?:@"",nil);return;
    }
#endif
    if(Equal(action,@"load")){
        [self.fileIO addOperationWithBlock:^{
            NSURL *url=DiaryURL();NSString *text=@"";
            if(url&&[NSFileManager.defaultManager fileExistsAtPath:url.path]){
                text=[NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:NULL];
                if(!text.length)text=nil;
            }
            BOOL group=GroupURL()!=nil;
            Main(^{
                if(!self.unlocked){reply(nil,@"Разблокируй дневник.");return;}
                if(!url||!text){reply(nil,@"Не удалось прочитать файл.");return;}
#if TAKT_WIDGET
                BOOL bell=YES;
#else
                BOOL bell=NO;
#endif
                BOOL returned=NO;
#if !defined(TAKT_PORTABLE_BUILD)
                // A terminated process can be relaunched directly from the app switcher.
                returned=!self.schoolBrowser&&(self.schoolInbox!=nil||HasSchoolTrip());
                if(returned)self.returnReady=YES;
#endif
                reply(@{@"schoolReturn":@(returned),@"payload":text,@"lock":@(Locked()),@"widget":@(group),@"bell":@(bell),@"route":self.pendingRoute?:@"",@"lowPower":@(NSProcessInfo.processInfo.isLowPowerModeEnabled)},nil);
                self.pendingRoute=nil;
            });
        }];
    }else if(Equal(action,@"save")){
        [self.fileIO addOperationWithBlock:^{
            BOOL ok=IsString(d[@"payload"])&&Save(d[@"payload"],DiaryURL());
            Main(^{ReplyBool(reply,ok,@"Не удалось записать дневник. Проверь свободное место.");});
        }];
    }else if(Equal(action,@"erase")){
        [self.fileIO addOperationWithBlock:^{
            NSFileManager *fm=NSFileManager.defaultManager;
            NSURL *url=DiaryURL(),*projection=GroupURL();
            BOOL removed=!projection||![fm fileExistsAtPath:projection.path]||[fm removeItemAtURL:projection error:NULL];
            BOOL ok=removed&&url&&(![fm fileExistsAtPath:url.path]||[fm removeItemAtURL:url error:NULL]);
            Main(^{
                if(!ok){reply(nil,@"Не удалось удалить записи. Открой дневник и повтори попытку.");return;}
                [NSUserDefaults.standardUserDefaults removeObjectForKey:LockKey];
#if !defined(TAKT_PORTABLE_BUILD)
                [self clearSchoolTrip];
                if(SchoolInboxFile(self.schoolInbox))[fm removeItemAtURL:self.schoolInbox error:NULL];
                self.schoolInbox=nil;
#endif
                SendReminders([NSArray array]);
                [UNUserNotificationCenter.currentNotificationCenter removeAllDeliveredNotifications];
#if TAKT_WIDGET
                TaktReloadWidget();
                [TaktBellBridge run:@"stop" with:@"" response:^(NSString *state,NSString *failure){reply(@YES,nil);}];
#else
                reply(@YES,nil);
#endif
            });
        }];
    }else if(Equal(action,@"bell")){
#if TAKT_WIDGET
        NSString *command=d[@"command"];
        if((!Equal(command,@"status")&&!Equal(command,@"start")&&!Equal(command,@"stop"))||!IsString(d[@"payload"])){
            reply(nil,@"Неизвестный режим таймера.");return;
        }
        [TaktBellBridge run:command with:d[@"payload"] response:^(NSString *state,NSString *failure){reply(state,failure);}];
#else
        reply(nil,@"Эта версия без Live Activities.");
#endif
    }else if(Equal(action,@"portal")){
        // This URL is fixed by the official student instructions. No injected web view, cookies or JS bridge.
        NSURL *url=[NSURL URLWithString:Portal];
        if(self.inBackground){reply(nil,@"Сначала открой дневник.");return;}
#if !defined(TAKT_PORTABLE_BUILD)
        if(self.presentedViewController||self.scanReply||self.schoolInbox){
            reply(nil,@"Сначала закрой окно переноса.");return;
        }
        [self clearSchoolTrip];
        NSUInteger trip=self.tripNumber;
        StartSchoolTrip(d[@"mode"]);
#endif
        if([d[@"external"] boolValue]||Locked()){
#if !defined(TAKT_PORTABLE_BUILD)
            self.schoolOutside=HasSchoolTrip();
#endif
            // iOS verifies the official /school* app association before handing off.
            [UIApplication.sharedApplication openURL:url options:@{UIApplicationOpenURLOptionUniversalLinksOnly:@YES} completionHandler:^(BOOL success){
                if(success){reply(@YES,nil);return;}
#if !defined(TAKT_PORTABLE_BUILD)
                if(self.tripNumber!=trip){reply(@NO,nil);return;}
#endif
                if(!self.unlocked||self.inBackground){
#if !defined(TAKT_PORTABLE_BUILD)
                    [self clearSchoolTrip];
#endif
                    reply(nil,@"Разблокируй дневник.");return;
                }
                // If the associated app is absent, allow the user's usual HTTPS handler.
                [UIApplication.sharedApplication openURL:url options:[NSDictionary dictionary] completionHandler:^(BOOL opened){
#if !defined(TAKT_PORTABLE_BUILD)
                    if(!opened&&self.tripNumber==trip)[self clearSchoolTrip];
#endif
                    ReplyBool(reply,opened,@"Не удалось открыть «Мою школу». Проверь доступ к сайту Госуслуг.");
                }];
            }];
        }else if(!self.presentedViewController){
            SFSafariViewController *browser=[[SFSafariViewController alloc] initWithURL:url];
#if !defined(TAKT_PORTABLE_BUILD)
            self.schoolBrowser=browser;browser.delegate=self;
            browser.presentationController.delegate=self;
#endif
            [self presentViewController:browser animated:YES completion:^{reply(@YES,nil);}];
        }else reply(nil,@"Закрой открытое окно и повтори вход.");
    }else if(Equal(action,@"lock"))[self changeLock:[d[@"enable"] boolValue] reply:reply];
    else if(Equal(action,@"export"))[self share:d reply:reply];
#if !defined(TAKT_PORTABLE_BUILD)
    else if(Equal(action,@"pasteSchool"))[self pasteSchool:d reply:reply];
    else if(Equal(action,@"takeSchoolReturn"))[self takeSchoolReturn:reply];
    else if(Equal(action,@"schoolFile"))[self chooseSchoolFile:reply];
#endif
    else if(Equal(action,@"scan"))[self scan:[d[@"batch"] boolValue] reply:reply];
    else if(Equal(action,@"allowNotifications")){
        [UNUserNotificationCenter.currentNotificationCenter requestAuthorizationWithOptions:UNAuthorizationOptionAlert|UNAuthorizationOptionSound completionHandler:^(BOOL granted,NSError *error){
            Main(^{reply(@(granted),nil);});
        }];
    }else if(Equal(action,@"schedule")){
        SendReminders([d[@"allow"] boolValue]?d[@"items"]:[NSArray array]);reply(@YES,nil);
    }else if(Equal(action,@"syncWidget")){
#if TAKT_WIDGET
        [self.fileIO addOperationWithBlock:^{
            NSURL *file=GroupURL();
            if(!file||!IsString(d[@"payload"])){Main(^{reply(nil,@"Нет доступа к виджету.");});return;}
            NSString *old=[NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:NULL];
            // Only the opt-in projection can refresh after relock. The full
            // diary and share-sheet temporary files always use Complete.
            BOOL changed=![old isEqualToString:d[@"payload"]];
            BOOL ok=!changed||WriteProtectedFile(d[@"payload"],file,NSDataWritingFileProtectionCompleteUntilFirstUserAuthentication);
            Main(^{
                if(ok&&changed)TaktReloadWidget();
                ReplyBool(reply,ok,@"Не удалось обновить виджет.");
            });
        }];
#else
        reply(@NO,nil);
#endif
    }else if(Equal(action,@"haptic")){
        UIImpactFeedbackGenerator *h=[[UIImpactFeedbackGenerator alloc] initWithStyle:Equal(d[@"strength"],@"success")?UIImpactFeedbackStyleMedium:UIImpactFeedbackStyleLight];
        [h impactOccurred];reply(@YES,nil);
    }else reply(nil,@"Неизвестная команда.");
}
@end

// Window size belongs to the scene and can change mid-edit, including between displays.
@interface TaktDelegate:UIResponder<UIApplicationDelegate,UNUserNotificationCenterDelegate>
@property(nonatomic,weak) TaktController *root;
@property(nonatomic,copy) NSString *pendingRoute;
@end
@interface TaktScene:UIResponder<UIWindowSceneDelegate>
@property(nonatomic,strong) UIWindow *window;
@property(nonatomic,strong) TaktController *root;
@end
@implementation TaktScene
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options{
    if(![scene isKindOfClass:UIWindowScene.class])return;
    TaktDelegate *delegate=(TaktDelegate *)UIApplication.sharedApplication.delegate;
    self.root=[TaktController new];delegate.root=self.root;
    NSString *route=options.notificationResponse.notification.request.content.userInfo[@"route"];
    self.root.pendingRoute=route?:WidgetRoute(options.URLContexts.anyObject.URL)?:delegate.pendingRoute;delegate.pendingRoute=nil;
#if !defined(TAKT_PORTABLE_BUILD)
    if(options.URLContexts.anyObject.URL.isFileURL)[self.root openSchoolCopy:options.URLContexts.anyObject.URL];
#endif
    self.window=[[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    self.window.rootViewController=self.root;
    [self.window makeKeyAndVisible];
}
- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)contexts{
#if !defined(TAKT_PORTABLE_BUILD)
    if(contexts.anyObject.URL.isFileURL){[self.root openSchoolCopy:contexts.anyObject.URL];return;}
#endif
    [self.root go:WidgetRoute(contexts.anyObject.URL)];
}
- (void)sceneDidBecomeActive:(UIScene *)scene{[self.root activate];}
- (void)sceneWillResignActive:(UIScene *)scene{[self.root mask];}
- (void)sceneDidEnterBackground:(UIScene *)scene{[self.root suspend];}
- (void)sceneDidDisconnect:(UIScene *)scene{
    [self.root suspend];
    [self.root.web.configuration.userContentController removeScriptMessageHandlerForName:@"takt" contentWorld:WKContentWorld.pageWorld];
    self.root=nil;self.window=nil;
}
@end
@implementation TaktDelegate
- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options{
    [UNUserNotificationCenter currentNotificationCenter].delegate=self;
    return YES;
}
- (void)userNotificationCenter:(UNUserNotificationCenter *)center didReceiveNotificationResponse:(UNNotificationResponse *)response withCompletionHandler:(void (^)(void))completion{
    NSString *route=response.notification.request.content.userInfo[@"route"];
    Main(^{if(self.root)[self.root go:route];else self.pendingRoute=route;completion();});
}
- (void)userNotificationCenter:(UNUserNotificationCenter *)center willPresentNotification:(UNNotification *)notification withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completion{
    completion(UNNotificationPresentationOptionBanner|UNNotificationPresentationOptionSound);
}
@end
int main(int argc,char **argv){
    @autoreleasepool{return UIApplicationMain(argc,argv,nil,@"TaktDelegate");}
}
