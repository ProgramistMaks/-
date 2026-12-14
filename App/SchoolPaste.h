// UIPasteControl supplies only the content the user explicitly pastes.
// No UIPasteboard reads, no preflight of the user's copied content.
#import <UIKit/UIKit.h>

typedef void (^TaktPasteCompletion)(NSArray<NSItemProvider *> *, NSString *);
@interface TaktSchoolPaste : UIViewController<UISheetPresentationControllerDelegate>
@property(nonatomic,copy) TaktPasteCompletion completion;
@property(nonatomic,strong) UIColor *accent;
@end

@implementation TaktSchoolPaste
- (void)finish:(NSArray<NSItemProvider *> *)items error:(NSString *)error {
    TaktPasteCompletion action=self.completion;
    if(!action)return;
    self.completion=nil;
    [self dismissViewControllerAnimated:YES completion:^{action(items,error);}];
}
- (void)cancel{[self finish:@[] error:nil];}
- (void)presentationControllerDidDismiss:(UIPresentationController *)controller {
    TaktPasteCompletion action=self.completion;
    self.completion=nil;
    if(action)action(@[],nil);
}
- (void)pasteItemProviders:(NSArray<NSItemProvider *> *)items {
    if(items.count>7){[self finish:nil error:@"Выбери до 7 снимков или один фрагмент текста."];return;}
    [self finish:[items copy] error:nil];
}
- (UILabel *)label:(NSString *)text style:(UIFontTextStyle)style {
    UILabel *label=[UILabel new];
    label.text=text;
    label.textAlignment=NSTextAlignmentCenter;
    label.numberOfLines=0;
    label.font=[UIFont preferredFontForTextStyle:style];
    label.adjustsFontForContentSizeCategory=YES;
    return label;
}
- (void)viewDidLoad {
    [super viewDidLoad];
    self.overrideUserInterfaceStyle=UIUserInterfaceStyleDark;
    self.view.backgroundColor=[UIColor colorWithRed:.067 green:.067 blue:.09 alpha:1];
    self.pasteConfiguration=[[UIPasteConfiguration alloc] initWithAcceptableTypeIdentifiers:@[@"public.image",@"public.plain-text"]];
    UIColor *accent=self.accent?:[UIColor colorWithRed:.79 green:.73 blue:1 alpha:1];
    UILabel *heading=[self label:@"Из «Моей школы»" style:UIFontTextStyleTitle2];
    heading.accessibilityTraits=UIAccessibilityTraitHeader;
    UILabel *note=[self label:@"Скопируй снимок или текст дневника. После вставки можно проверить каждую запись." style:UIFontTextStyleSubheadline];
    note.textColor=UIColor.secondaryLabelColor;
    UIPasteControlConfiguration *config=[UIPasteControlConfiguration new];
    config.baseBackgroundColor=accent;
    config.baseForegroundColor=UIColor.blackColor;
    config.displayMode=UIPasteControlDisplayModeIconAndLabel;
    UIPasteControl *paste=[[UIPasteControl alloc] initWithConfiguration:config];
    paste.target=self;
    UIButton *cancel=[UIButton buttonWithType:UIButtonTypeSystem];
    [cancel setTitle:@"Отмена" forState:UIControlStateNormal];
    [cancel setTitleColor:accent forState:UIControlStateNormal];
    cancel.titleLabel.font=[UIFont preferredFontForTextStyle:UIFontTextStyleHeadline];
    cancel.titleLabel.adjustsFontForContentSizeCategory=YES;
    [cancel addTarget:self action:@selector(cancel) forControlEvents:UIControlEventTouchUpInside];
    UIStackView *stack=[[UIStackView alloc] initWithArrangedSubviews:@[heading,note,paste,cancel]];
    stack.axis=UILayoutConstraintAxisVertical;
    stack.spacing=14;
    [stack setCustomSpacing:24 afterView:note];
    [stack setCustomSpacing:6 afterView:paste];
    UIScrollView *scroll=[UIScrollView new];
    stack.translatesAutoresizingMaskIntoConstraints=NO;
    scroll.translatesAutoresizingMaskIntoConstraints=NO;
    [self.view addSubview:scroll];[scroll addSubview:stack];
    UILayoutGuide *safe=self.view.safeAreaLayoutGuide,*frame=scroll.frameLayoutGuide,*content=scroll.contentLayoutGuide;
    NSLayoutConstraint *width=[stack.widthAnchor constraintEqualToAnchor:frame.widthAnchor constant:-48];
    width.priority=UILayoutPriorityDefaultHigh;
    NSLayoutConstraint *center=[stack.centerYAnchor constraintEqualToAnchor:frame.centerYAnchor];
    center.priority=UILayoutPriorityDefaultLow;
    [NSLayoutConstraint activateConstraints:@[
        [scroll.topAnchor constraintEqualToAnchor:safe.topAnchor],
        [scroll.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor],
        [scroll.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor],
        [scroll.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor],
        [content.widthAnchor constraintEqualToAnchor:frame.widthAnchor],
        [content.heightAnchor constraintGreaterThanOrEqualToAnchor:frame.heightAnchor],
        [stack.centerXAnchor constraintEqualToAnchor:content.centerXAnchor],
        [stack.centerYAnchor constraintEqualToAnchor:content.centerYAnchor],
        [stack.widthAnchor constraintLessThanOrEqualToConstant:380],
        [stack.topAnchor constraintGreaterThanOrEqualToAnchor:content.topAnchor constant:36],
        [stack.bottomAnchor constraintLessThanOrEqualToAnchor:content.bottomAnchor constant:-36],
        [paste.heightAnchor constraintGreaterThanOrEqualToConstant:54],
        [cancel.heightAnchor constraintGreaterThanOrEqualToConstant:48],width,center
    ]];
}
@end
