import { createServer } from 'vite'

let cached

/**
 * Build the rich demo workbook straight from src/model.ts. The app now boots
 * into a blank canvas, so the browser/desktop smoke suites load this fixture
 * through the normal "open JSON workbook" path for their populated-tree
 * assertions. Keeping example() as the single source of truth means the two
 * suites cannot drift from the unit-test fixture.
 */
export async function loadExampleWorkbook() {
  if (!cached) {
    const server = await createServer({
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'silent'
    })
    try {
      const model = await server.ssrLoadModule('/src/model.ts')
      cached = model.example()
    } finally {
      await server.close()
    }
  }
  return cached
}
