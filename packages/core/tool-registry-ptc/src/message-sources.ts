/**
 * Declarations the PTC registry adds to shared, merge-extensible interfaces.
 *
 * @module @deepseek-ai/dsh-tool-registry-ptc/message-sources
 */

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** PTC context, including deferred subcall images and host environment-reset notices. */
    'ptc-mode': { kind: 'ptc-mode' }
  }
}

export {}
