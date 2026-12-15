import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Static checks on the Swift installed into SceneDelegate. Exercising ImageIO,
// UIKit presentation and cancellation still requires an iOS build and device.
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('native/ios-preview/RunnitSessionVault.swift');
const card=source.slice(source.indexOf('@objc(RunnitTimeCard)'),source.indexOf('@objc(RunnitSessionVault)'));
const share=card.slice(card.indexOf('@objc public func share'));
function ordered(text,...parts){
  let offset=0;
  for(const part of parts){
    const position=text.indexOf(part,offset);
    assert.ok(position>=0,'Missing or out of order: '+part);
    offset=position+part.length;
  }
}

test('one time-card plugin exposes only the finish, route and stats share promises with PNG input',()=>{
  const bridge=source.slice(0,source.indexOf('@objc(RunnitTimeCard)'));
  for(const plugin of ['RunnitSessionVault','RunnitSensorProbe','RunnitTimeCard'])
    assert.equal(bridge.split('bridge?.registerPluginInstance('+plugin+'())').length,2);
  assert.match(card,/class RunnitTimeCard: CAPPlugin, CAPBridgedPlugin/);
  assert.match(card,/let jsName = "RunnitTimeCard"/);
  assert.deepEqual(card.match(/CAPPluginMethod\(.+\)/g),[
    'CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)',
    'CAPPluginMethod(name: "shareStats", returnType: CAPPluginReturnPromise)',
    'CAPPluginMethod(name: "shareRoute", returnType: CAPPluginReturnPromise)',
  ]);
  assert.deepEqual(card.match(/call\.get\w+\(.+?\)/g),['call.getString("png")']);
  assert.match(read('scripts/build-ios-preview.sh'),/python3 install-ios-vault.py/);
  assert.equal(JSON.parse(read('native/ios-preview/capacitor.config.json')).loggingBehavior,'none');
});

test('Swift bounds canonical base64 and requires a terminated non-animated PNG before decoding pixels',()=>{
  assert.match(card,/let byteLimit = 6 \* 1024 \* 1024/);
  ordered(share,'!png.isEmpty','png.utf8.count <= Self.byteLimit / 3 * 4','Self.redraw(png)');
  ordered(card,'data.starts(with: [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])',
    'size <= data.count - offset - 12','"acTL".utf8','"fcTL".utf8','"fdAT".utf8','"IEND".utf8',
    'size == 0 && offset + 12 == data.count');
  ordered(card,'Data(base64Encoded: png)','data.count <= byteLimit','data.base64EncodedString() == png',
    'singlePNG(data)','CGImageSourceCreateWithData','UTType.png.identifier','CGImageSourceGetCount(source) == 1',
    'CGImageSourceGetStatus(source) == .statusComplete','CGImageSourceCopyPropertiesAtIndex',
    'kCGImagePropertyPixelWidth] as? Int == 1080','kCGImagePropertyPixelHeight] as? Int == 1080',
    'CGImageSourceCreateImageAtIndex','kCGImageSourceShouldCacheImmediately: true',
    'CGImageSourceGetStatusAtIndex(source, 0) == .statusComplete','pixels.width == 1080, pixels.height == 1080');
  assert.doesNotMatch(card,/ignoreUnknownCharacters|UIImage\(data:/);
});

test('only fresh opaque pixels enter UIKit without files, photos access, metadata or logs',()=>{
  ordered(card,'CGColorSpace.sRGB','CGContext(data: nil, width: 1080, height: 1080',
    'CGImageAlphaInfo.noneSkipLast','canvas.setFillColor(red: 1, green: 1, blue: 1, alpha: 1)',
    'canvas.fill(bounds)','canvas.draw(pixels, in: bounds)','return canvas.makeImage()',
    'UIActivityViewController(activityItems: [UIImage(cgImage: image)], applicationActivities: nil)',
    'activity.excludedActivityTypes = [.saveToCameraRoll]');
  assert.doesNotMatch(card,/FileManager|\.write\(|temporaryDirectory|URLSession|UIPasteboard|PHPhoto|UIImageWrite|CGImageDestination|NSLog|print\(|trace\(|SecItem|UserDefaults/);
  assert.doesNotMatch(source,/^import Photos/m);
});

test('the exact bundled path is pinned at the bridge hop, after decoding and on completion',()=>{
  ordered(card,'url.scheme == "capacitor"','url.host == "localhost"','url.port == nil','url.user == nil',
    'url.password == nil','URLComponents(url: url, resolvingAgainstBaseURL: false)',
    'let path = parts.percentEncodedPath','if path == "/routes"','parts.fragment == nil','parts.percentEncodedQuery',
    '^run=(local-|shared-)?[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',
    'return path + "?" + query',
    'path == "/ghost-run" || path == "/map" || path == "/stats"','else { return nil }','return path');
  ordered(share,'@objc public func share(', 'presentCard(call, source: .race)',
    '@objc public func shareStats(', 'presentCard(call, source: .stats)',
    '@objc public func shareRoute(', 'presentCard(call, source: .route)',
    'private func presentCard(', 'DispatchQueue.main.async', 'let path = self.cardPath()',
    '(path == "/stats") == (source == .stats)','path.hasPrefix("/routes?run=") == (source == .route)','Self.activeCall = call','Self.redraw(png)','self.cardPath() == path',
    'UIActivityViewController','activity.completionWithItemsHandler','self.cardPath() != path',
    'call.reject("Sharing failed")','call.resolve(["completed": completed])');
});

test('the original dialog path survives asset loading, PNG encoding and the second gesture',()=>{
  const dialog=read('src/street/ui/ResultCard.tsx');
  ordered(dialog,'await Promise.all([logo.decode(),art.decode(),document.fonts.ready])',
    'if(!current())throw Error()','canvas.toBlob','if(!current())throw Error()','return new File');
  ordered(dialog,'async function prepare()', 'const path=ios && timeCardPath(window.location.href,ios)',
    'timeCardPath(window.location.href,ios)===path','if(!allowed())throw Error()',
    'await renderCard(props,allowed)','if(!allowed())throw Error()','set({file,url:source.current,ios,path,',
    'async function send()', 'const {ios,path}=card','source.current===card.url',
    'timeCardPath(window.location.href,ios)===path','if(!current())throw Error()',
    'await share(window,card.file,current)','if(!current())throw Error()');
});

test('a single foreground sheet rechecks the active scene after background decoding and handles iPad and cancellation',()=>{
  ordered(card,'UIApplication.shared.applicationState == .active',
    'controller.viewIfLoaded?.window','window.isKeyWindow','window.windowScene?.activationState == .foregroundActive',
    '!controller.isBeingPresented','!controller.isBeingDismissed','controller.transitionCoordinator == nil',
    'controller.presentedViewController == nil');
  ordered(share,'DispatchQueue.main.async','Self.activeCall == nil','self.presenter() != nil',
    'Self.activeCall = call','DispatchQueue.global(qos: .userInitiated).async','Self.redraw(png)',
    'DispatchQueue.main.async','let presenter = self.presenter()','Self.activeCall = nil','UIActivityViewController',
    'popover.sourceView = presenter.view','popover.sourceRect = CGRect(x: bounds.midX, y: bounds.midY',
    'activity.completionWithItemsHandler','Self.activeCall === call','Self.activeCall = nil','if error != nil',
    'call.resolve(["completed": completed])','presenter.present(activity, animated: true)',
    'activity.presentingViewController == nil','Self.activeCall = nil');
  assert.equal(share.split('call.resolve(').length,2);
  assert.equal(share.split('presenter.present(').length,2);
});
