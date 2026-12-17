import { mergeConfig } from 'vite'
import base from './vite.config'

export default mergeConfig(base, {
  test: {
    browser: {
      api: { host: '127.0.0.1', port: 62000 },
    },
  },
})
