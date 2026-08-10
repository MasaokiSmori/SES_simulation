import { useEffect, useRef } from 'react'

/**
 * モーダルの共通挙動をまとめる。
 *
 * `role="dialog" aria-modal="true"` を付けただけでは、実際の挙動は伴わない。
 * - Escape で閉じられない
 * - Tab で背後の画面へフォーカスが抜ける
 * - 閉じたあと、開く前の場所へフォーカスが戻らない
 * - 背後のページがスクロールできてしまう
 *
 * これらを一箇所で面倒を見る。`dismissible: false` を渡すと Escape では閉じない
 * （回答必須のイベントモーダル向け）。
 */
export const useModal = (
  open: boolean,
  onClose: () => void,
  options: { dismissible?: boolean } = {},
) => {
  const { dismissible = true } = options
  const containerRef = useRef<HTMLElement>(null)

  useEffect(() => {
    // 閉じている間は何もしない。常時フォーカスや背景スクロールを触らないようにする
    if (!open) return
    const container = containerRef.current
    const previouslyFocused = document.activeElement as HTMLElement | null

    // 開いたらダイアログ内へフォーカスを移す
    const focusable = () => Array.from(
      container?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
      ) ?? [],
    )
    ;(focusable()[0] ?? container)?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible) {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab') return

      // Tab がダイアログの外へ出ないよう、端で巻き戻す
      const items = focusable()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !container?.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      previouslyFocused?.focus?.()
    }
  }, [open, onClose, dismissible])

  return containerRef
}
