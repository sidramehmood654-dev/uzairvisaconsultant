import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"

const SITE_ORIGIN = "https://uzairvisaconsultant.vercel.app"
const OUTPUT_DIR = resolve("dist")

function getCanonicalTag(html: string, label: string) {
  const tags = html.match(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/gi) ?? []
  if (tags.length !== 1) {
    throw new Error(`${label} must contain exactly one canonical link; found ${tags.length}`)
  }
  return tags[0]
}

function canonicalHref(tag: string) {
  return tag.match(/\bhref=["']([^"']+)["']/i)?.[1] ?? null
}

function routeOutputPath(pathname: string) {
  const relativePath = pathname.replace(/^\/+/, "")
  return resolve(OUTPUT_DIR, "__route_html", `${relativePath}.html`)
}

async function main() {
  const [sitemap, vercelConfigText, indexHtml] = await Promise.all([
    readFile(resolve("public/sitemap.xml"), "utf8"),
    readFile(resolve("vercel.json"), "utf8"),
    readFile(resolve(OUTPUT_DIR, "index.html"), "utf8"),
  ])
  const vercelConfig = JSON.parse(vercelConfigText) as {
    rewrites?: Array<{ source: string; destination: string }>
  }
  const sitemapUrls = [...sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((match) =>
    match[1].trim(),
  )

  if (sitemapUrls.length !== 21) {
    throw new Error(`Expected 21 public sitemap URLs; found ${sitemapUrls.length}`)
  }

  const homepageCanonical = getCanonicalTag(indexHtml, "Homepage HTML")
  const homepageUrl = `${SITE_ORIGIN}/`
  if (canonicalHref(homepageCanonical) !== homepageUrl) {
    throw new Error(`Homepage canonical must be ${homepageUrl}`)
  }
  if (!/\bdata-rh=["']true["']/i.test(homepageCanonical)) {
    throw new Error("Homepage canonical must be marked for react-helmet-async to reuse")
  }

  for (const url of sitemapUrls) {
    const parsedUrl = new URL(url)
    if (parsedUrl.origin !== SITE_ORIGIN || parsedUrl.search || parsedUrl.hash) {
      throw new Error(`Unexpected sitemap URL: ${url}`)
    }

    const pathname = parsedUrl.pathname
    if (pathname === "/") {
      console.log(`${url} | 1 canonical | ${homepageUrl}`)
      continue
    }

    const destination = `/__route_html${pathname}.html`
    const rewrite = vercelConfig.rewrites?.find((entry) => entry.source === pathname)
    if (rewrite?.destination !== destination) {
      throw new Error(`Missing exact Vercel rewrite for ${pathname} -> ${destination}`)
    }

    const routeHtml = indexHtml.replace(homepageCanonical, (tag) =>
      tag.replace(/\bhref=(["'])[^"']*\1/i, `href="${url}"`),
    )
    const routeCanonical = getCanonicalTag(routeHtml, pathname)
    if (canonicalHref(routeCanonical) !== url) {
      throw new Error(`${pathname} canonical mismatch: ${canonicalHref(routeCanonical)}`)
    }
    if (!/\bdata-rh=["']true["']/i.test(routeCanonical)) {
      throw new Error(`${pathname} canonical is not managed by react-helmet-async`)
    }

    const outputPath = routeOutputPath(pathname)
    await mkdir(dirname(outputPath), { recursive: true })
    await writeFile(outputPath, routeHtml, "utf8")
    console.log(`${url} | 1 canonical | ${canonicalHref(routeCanonical)}`)
  }

  console.log(`Generated and verified ${sitemapUrls.length} route HTML responses.`)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})