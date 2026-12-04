import { describe, expect, it } from 'vitest'
import type { TypedSearchCountsResponse, TypedSearchFilter, TypedSearchRequest, TypedSearchScope } from 'src/types/typedSearch'

// These checks run in the type check (`tsc`): an unused `@ts-expect-error` fails it.
describe('TypedSearchRequest', () => {
  it('accepts each scope alone', () => {
    const scopes: TypedSearchScope[] = [
      { library: null },
      { library: 'broad' },
      { ownedByMe: true },
      { dacIds: [1, 2] },
      { studyId: 42 },
      { datasetIds: [10, 11] },
      { datasetIdentifiers: ['DUOS-000123'] },
    ]
    expect(scopes).toHaveLength(7)
  })

  it('refuses a scope with two keys, or with none', () => {
    // @ts-expect-error two scopes
    const two: TypedSearchScope = { library: null, studyId: 42 }
    // @ts-expect-error no scope
    const none: TypedSearchScope = {}
    // @ts-expect-error ownedByMe is true or absent
    const notOwned: TypedSearchScope = { ownedByMe: false }
    expect([two, none, notOwned]).toHaveLength(3)
  })

  it('accepts a filter with values or with a range, not with both', () => {
    const filters: TypedSearchFilter[] = [
      { key: 'dataType', values: ['WGS'] },
      { key: 'instantApproval', values: [true] },
      { key: 'participantCount', gte: 100 },
      { key: 'createDate', gte: '2026-01-01', lte: '2026-12-31' },
    ]
    // @ts-expect-error values and a range
    const both: TypedSearchFilter = { key: 'participantCount', values: ['100'], gte: 100 }
    // @ts-expect-error neither values nor a range
    const neither: TypedSearchFilter = { key: 'participantCount' }
    expect([...filters, both, neither]).toHaveLength(6)
  })

  it('accepts only the fields of the view', () => {
    const requests: TypedSearchRequest[] = [
      { view: 'datasets', scope: { library: null }, search: 'sequencing', facets: [{ key: 'dac' }], sort: { key: 'datasetName', order: 'asc' }, page: { limit: 0 }, projection: 'library' },
      { view: 'assets', assetType: 'models', scope: { ownedByMe: true } },
      { view: 'counts', scope: { library: null }, search: 'cardiac', filters: [{ key: 'dataType', values: ['WGS'] }] },
    ]
    // @ts-expect-error the assets view needs an asset type
    const noAssetType: TypedSearchRequest = { view: 'assets', scope: { library: null } }
    // @ts-expect-error only the assets view has an asset type
    const assetType: TypedSearchRequest = { view: 'studies', assetType: 'models', scope: { library: null } }
    // @ts-expect-error the counts view has no page
    const countsPage: TypedSearchRequest = { view: 'counts', scope: { library: null }, page: { offset: 0, limit: 25 } }
    expect([...requests, noAssetType, assetType, countsPage]).toHaveLength(6)
  })

  it('accepts only the scopes of the view', () => {
    const requests: TypedSearchRequest[] = [
      { view: 'datasets', scope: { dacIds: [3] } },
      { view: 'studies', scope: { studyId: 42 } },
      { view: 'assets', assetType: 'models', scope: { library: 'broad' } },
      { view: 'counts', scope: { ownedByMe: true } },
    ]
    // @ts-expect-error the studies view has no DAC scope
    const studiesOfDacs: TypedSearchRequest = { view: 'studies', scope: { dacIds: [3] } }
    // @ts-expect-error the assets view has the library and ownedByMe scopes only
    const assetsOfDacs: TypedSearchRequest = { view: 'assets', assetType: 'models', scope: { dacIds: [3] } }
    // @ts-expect-error the counts view has the library and ownedByMe scopes only
    const countsOfStudy: TypedSearchRequest = { view: 'counts', scope: { studyId: 42 } }
    expect([...requests, studiesOfDacs, assetsOfDacs, countsOfStudy]).toHaveLength(7)
  })

  it('names the ten totals of the counts view', () => {
    const totals: TypedSearchCountsResponse['totals'] = {
      studies: 18,
      datasets: 42,
      models: 3,
      workspaces: 2,
      clinical_trials: 4,
      biospecimens: 120,
      publications: 14,
      presentations: 6,
      intellectual_properties: 1,
      funding_resources: 5,
    }
    // @ts-expect-error a name that the counts view does not have
    const unknownName: number = totals.datsets
    expect(unknownName).toBeUndefined()
  })
})
