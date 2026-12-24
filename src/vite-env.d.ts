/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly PAQWING_BUILD: {
    readonly commit: string
    readonly time: string
  } | null
}
