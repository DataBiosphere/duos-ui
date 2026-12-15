import type { Page } from '@playwright/test'

const isBannerFeed = (url: URL): boolean =>
  url.origin === 'https://storage.googleapis.com' && url.pathname.startsWith('/duos-banners-')

/**
 * Answers the notification banner feed with no banners. The header renders the live feed above the
 * Sign In button when it arrives, so a banner can move the button between a click's press and
 * release, and the browser then sends the button no click (DT-4726). Call it before navigating.
 */
export async function stubEmptyBanners(page: Page): Promise<void> {
  await page.route(isBannerFeed, route => route.fulfill({
    json: [],
    headers: { 'access-control-allow-origin': '*' },
  }))
}
