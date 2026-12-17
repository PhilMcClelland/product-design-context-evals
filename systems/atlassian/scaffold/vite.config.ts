import { compiled } from '@compiled/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    // Compiled (the CSS-in-JS behind @atlaskit/css: `css`, `cssMap`) runs before the React plugin.
    // The tokens Babel plugin turns token('…') into static CSS variables so Compiled can read them.
    compiled({ importSources: ['@atlaskit/css'], transformerBabelPlugins: ['@atlaskit/tokens/babel-plugin'] }),
    react(),
  ],
})
