import type { BatonApi } from '../../preload/index'

declare global {
  interface Window {
    baton: BatonApi
  }
}

export {}
