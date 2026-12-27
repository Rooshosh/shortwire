// Prints the text in a picture, one line each: x, y (0 to 1, from the top left) and the words. Runs on the Mac.
#import <Foundation/Foundation.h>
#import <Vision/Vision.h>

int main(int argc, char **argv) {
  @autoreleasepool {
    VNRecognizeTextRequest *request = [VNRecognizeTextRequest new];
    request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
    request.usesLanguageCorrection = NO;
    [[[VNImageRequestHandler alloc] initWithURL:[NSURL fileURLWithPath:@(argv[1])] options:@{}] performRequests:@[request] error:nil];
    for (VNRecognizedTextObservation *line in request.results) {
      CGRect box = line.boundingBox;
      printf("%.4f\t%.4f\t%s\n", CGRectGetMidX(box), 1 - CGRectGetMidY(box), [line topCandidates:1].firstObject.string.UTF8String);
    }
  }
}
