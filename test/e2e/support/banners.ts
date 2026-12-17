import type { Page } from '@playwright/test'

export const isBannerFeed = (url: URL): boolean =>
  url.origin === 'https://storage.googleapis.com' && url.pathname.startsWith('/duos-banners-')

/**
 * Answers the notification banner feed with no banners, so the live feed's content cannot change
 * what a spec sees. Call it before navigating.
 */
export async function stubEmptyBanners(page: Page): Promise<void> {
  await page.route(isBannerFeed, route => route.fulfill({
    json: [],
    headers: { 'access-control-allow-origin': '*' },
  }))
}
