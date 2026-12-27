// These load with import(), so they may import their library at the top. A new viewer is covered by its folder.
const LAZY = /\/(pdfconvert|pdfkit|lo|diag|Diagnostics|viewers\/(?!index\b)[^/]+?)(\.ts|\.svelte)?$/

const check = (ctx) => (node) => {
  const from = node.source?.value
  if (!from || (node.importKind ?? node.exportKind) === 'type' || /^(svelte|@fontsource)(\/|$)|\?url$/.test(from)) return
  if (!from.startsWith('.') || LAZY.test(from))
    ctx.report({ node, message: `'${from}' would ship with the first load. Load it with import() inside the job or viewer that needs it.` })
}

// The slim-pdf-lib plugin in vite.config.ts cuts these out of the build, so they would work in dev and throw for users.
const CUT = /^(drawText|drawSvg|embedFont|embedStandardFont|getForm)$/

export default {
  meta: { name: 'locadocs' },
  rules: {
    'slim-pdf-lib': {
      create: (ctx) => ({
        MemberExpression(node) {
          if (CUT.test(node.property.name))
            ctx.report({ node, message: `The build leaves out what ${node.property.name} needs. Change slim-pdf-lib in vite.config.ts first.` })
        },
      }),
    },
    'light-first-load': {
      create: (ctx) => (LAZY.test(ctx.filename) ? {} : { ImportDeclaration: check(ctx), ExportNamedDeclaration: check(ctx), ExportAllDeclaration: check(ctx) }),
    },
  },
}
