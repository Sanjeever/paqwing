import {
  createServerEntry,
  createStartHandler,
  defaultRenderHandler,
} from '@tanstack/react-start/server'

export default createServerEntry({
  fetch: createStartHandler(defaultRenderHandler),
})
