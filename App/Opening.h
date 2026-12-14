#import <QuartzCore/QuartzCore.h>

// Visible only while the local WebKit view paints its first frame.
// This view never covers an identity prompt and contains no diary information.
@interface TaktOpening : UIView
@property(nonatomic,strong) UIImageView *mark;
@property(nonatomic,strong) NSArray<UIView *> *dots;
@property(nonatomic,strong) UIButton *retry;
- (void)allowRetry;
@end

@implementation TaktOpening
- (instancetype)initWithFrame:(CGRect)frame {
    self=[super initWithFrame:frame];
    if(!self)return nil;
    self.autoresizingMask=UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;
    self.backgroundColor=[UIColor colorWithRed:7./255 green:7./255 blue:10./255 alpha:1];
    self.accessibilityIdentifier=@"TaktOpening";
    self.mark=[[UIImageView alloc] initWithImage:[UIImage imageNamed:@"AppIcon60x60"]];
    self.mark.clipsToBounds=YES;
    self.mark.layer.cornerRadius=14;
    self.mark.isAccessibilityElement=YES;
    self.mark.accessibilityLabel=@"Открываю дневник";
    [self addSubview:self.mark];

    UIColor *accent=[UIColor colorWithRed:.796 green:.729 blue:1 alpha:1];
    self.dots=@[[UIView new],[UIView new],[UIView new]];
    for(UIView *dot in self.dots){
        dot.backgroundColor=accent;
        dot.layer.cornerRadius=3;
        dot.bounds=CGRectMake(0,0,6,6);
        [self addSubview:dot];
    }
    self.retry=[UIButton buttonWithType:UIButtonTypeSystem];
    [self.retry setTitle:@"Повторить запуск" forState:UIControlStateNormal];
    [self.retry setTitleColor:accent forState:UIControlStateNormal];
    self.retry.hidden=YES;
    [self addSubview:self.retry];
    return self;
}
- (void)didMoveToWindow {
    [super didMoveToWindow];
    NSInteger i=0;
    BOOL move=self.window&&!UIAccessibilityIsReduceMotionEnabled()&&!NSProcessInfo.processInfo.isLowPowerModeEnabled;
    for(UIView *dot in self.dots){
        [dot.layer removeAllAnimations];
        dot.alpha=move ? .32 : 1;
        dot.transform=CGAffineTransformIdentity;
        if(move){
            [UIView animateWithDuration:.5 delay:.115*i
                options:UIViewAnimationOptionAutoreverse|UIViewAnimationOptionRepeat|
                        UIViewAnimationOptionCurveEaseInOut|UIViewAnimationOptionAllowUserInteraction
                animations:^{dot.alpha=1;dot.transform=CGAffineTransformMakeTranslation(0,-5);}
                completion:nil];
        }
        i++;
    }
}
- (void)allowRetry {
    if(!self.superview)return;
    for(UIView *dot in self.dots){[dot.layer removeAllAnimations];dot.hidden=YES;}
    self.mark.accessibilityLabel=@"Такт";
    self.retry.hidden=NO;
}
- (void)layoutSubviews {
    [super layoutSubviews];
    CGRect box=UIEdgeInsetsInsetRect(self.bounds,self.safeAreaInsets);
#if __IPHONE_OS_VERSION_MAX_ALLOWED >= 270100
    if(@available(iOS 27.1,*)){
        UIViewReservedRegion *fold=[self reservedRegionsOfKind:[UIViewReservedRegionKind divisionRegionKind]].firstObject;
        if(fold&&fold.isActive&&CGRectIntersectsRect(box,fold.frame)){
            if(fold.frame.size.height>fold.frame.size.width){
                box.size.width=MAX(0,CGRectGetMinX(fold.frame)-fold.margins.left-CGRectGetMinX(box));
            }else{
                box.size.height=MAX(0,CGRectGetMinY(fold.frame)-fold.margins.top-CGRectGetMinY(box));
            }
        }
    }
#endif
    CGFloat x=CGRectGetMidX(box),y=CGRectGetMidY(box);
    self.mark.frame=CGRectMake(x-30,y-30,60,60);
    NSInteger i=0;
    for(UIView *dot in self.dots){dot.center=CGPointMake(x+14*(i-1),y+57);i++;}
    self.retry.frame=CGRectMake(x-108,y+38,216,50);
}
@end
