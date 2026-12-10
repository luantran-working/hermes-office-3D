// Bundled font for every 3D label.
//
// drei's <Text> (troika-three-text) downloads its default Roboto from a CDN on
// first use. When that request never settles — it did not inside the packaged
// Tauri WebView2 build — the whole canvas subtree suspends and the viewport
// stays a flat background colour with no error anywhere. Shipping the font in
// the bundle removes that network dependency completely.
// A static instance (Onest Medium, instanced from the variable font) is used on
// purpose: troika's parser is happiest with a plain TrueType file, and keeping
// it in the bundle removes the network dependency completely.
import fontUrl from '../../assets/fonts/Onest-Variable.ttf?url';

export const SCENE_FONT_URL = fontUrl;
