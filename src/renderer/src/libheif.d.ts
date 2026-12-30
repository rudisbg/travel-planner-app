declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  interface HeifImage { is_primary(): boolean; get_width(): number; get_height(): number; display(into: ImageData, done: (shown: ImageData | null) => void): void }
  export default function libheif(): { HeifDecoder: new () => { decode(file: Uint8Array): HeifImage[] } }
}
