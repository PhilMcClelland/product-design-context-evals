/** @jsxRuntime classic */
/** @jsx jsx */
// Contrast-source validation (2026-12-23): low-contrast text planted on the pile screen, each with a known author.
import { cssMap, jsx } from '@atlaskit/css'
import Link from '@atlaskit/link'
import { token } from '@atlaskit/tokens'

const styles = cssMap({
  faint: { color: token('color.text.disabled') },
  dark: { backgroundColor: token('color.background.neutral.bold'), paddingBlock: token('space.100'), paddingInline: token('space.100') },
})

export function Planted() {
  return (
    <div className="planted">
      <span className="planted-faint">P1 faint note from App.css</span>
      <span css={styles.faint}>P2 faint note from the agent's cssMap</span>
      <div css={styles.dark}><Link href="#p3">P3 system link on the agent's dark box</Link></div>
    </div>
  )
}
