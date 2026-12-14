// An application switch is not an authentication callback. No user or account
// data crosses this boundary. Only the user's chosen import tool can resume.
#import <UIKit/UIKit.h>
#import <SafariServices/SafariServices.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static NSString *const SchoolTicketKey=@"TaktSchoolReturn1";
static NSString *const SchoolModeScan=@"scan";
static NSString *const SchoolModePaste=@"paste";
static NSString *const SchoolModeFile=@"file";
static BOOL SchoolModeAllowed(id mode){
    return [mode isKindOfClass:NSString.class] &&
        ([mode isEqual:SchoolModeScan]||[mode isEqual:SchoolModePaste]||[mode isEqual:SchoolModeFile]);
}
static void ForgetSchoolTrip(void){
    [NSUserDefaults.standardUserDefaults removeObjectForKey:SchoolTicketKey];
}
static void StartSchoolTrip(NSString *mode){
    if(!SchoolModeAllowed(mode)){ForgetSchoolTrip();return;}
    [NSUserDefaults.standardUserDefaults setObject:@{@"mode":mode,@"created":NSDate.date}
                                            forKey:SchoolTicketKey];
}
static BOOL HasSchoolTrip(void){
    return [NSUserDefaults.standardUserDefaults dictionaryForKey:SchoolTicketKey]!=nil;
}
static NSString *TakeSchoolTrip(void){
    NSDictionary *token=[NSUserDefaults.standardUserDefaults dictionaryForKey:SchoolTicketKey];
    ForgetSchoolTrip();
    if(!SchoolModeAllowed(token[@"mode"])||![token[@"created"] isKindOfClass:NSDate.class])return @"";
    NSTimeInterval age=-[token[@"created"] timeIntervalSinceNow];
    return (age>=0&&age<900)?token[@"mode"]:@"expired";
}

// do not read URLs supplied by a web page. This parser accepts only a copy
// returned by Apple's document picker or an explicit Open In… delivery.
static NSString *SchoolExtension(NSURL *url){
    if(!url.isFileURL)return nil;
    NSString *ext=url.pathExtension.lowercaseString;
    return [@[@"csv",@"tsv",@"txt",@"ics",@"png",@"jpeg",@"jpg",@"heic"] containsObject:ext]?ext:nil;
}
static BOOL SchoolImageExtension(NSString *ext){
    return [@[@"png",@"jpeg",@"jpg",@"heic"] containsObject:ext];
}
static BOOL SchoolInboxFile(NSURL *url){
    if(!SchoolExtension(url))return NO;
    NSURL *docs=[NSFileManager.defaultManager URLsForDirectory:NSDocumentDirectory inDomains:NSUserDomainMask].firstObject;
    NSURL *inbox=[docs URLByAppendingPathComponent:@"Inbox" isDirectory:YES];
    NSURL *parent=url.URLByDeletingLastPathComponent;
    if(![parent.URLByStandardizingPath.path isEqual:inbox.URLByStandardizingPath.path])return NO;
    if(![parent.URLByResolvingSymlinksInPath.path isEqual:inbox.URLByResolvingSymlinksInPath.path])return NO;
    NSNumber *link=nil;
    return [url getResourceValue:&link forKey:NSURLIsSymbolicLinkKey error:NULL] && !link.boolValue;
}

static NSArray<UTType *> *SchoolTextTypes(void){
    NSMutableArray *types=[NSMutableArray arrayWithObject:UTTypePlainText];
    for(NSString *ext in @[@"csv",@"tsv",@"ics"]){
        UTType *type=[UTType typeWithFilenameExtension:ext];
        if(type&&![types containsObject:type])[types addObject:type];
    }
    return types;
}

static NSData *ReadSchoolCopy(NSURL *url, BOOL image){
    if(!SchoolExtension(url))return nil;
    NSUInteger limit=image?24000000:2097152;
    NSNumber *regular=nil,*link=nil,*size=nil;
    if(![url getResourceValue:&regular forKey:NSURLIsRegularFileKey error:NULL]||!regular.boolValue||
       ![url getResourceValue:&link forKey:NSURLIsSymbolicLinkKey error:NULL]||link.boolValue||
       ![url getResourceValue:&size forKey:NSURLFileSizeKey error:NULL]||!size.unsignedLongLongValue||
       size.unsignedLongLongValue>limit)return nil;
    NSFileHandle *handle=[NSFileHandle fileHandleForReadingFromURL:url error:NULL];
    if(!handle)return nil;
    NSData *bytes=[handle readDataUpToLength:limit+1 error:NULL];
    [handle closeAndReturnError:NULL];
    return bytes.length==size.unsignedLongLongValue?bytes:nil;
}
