import { refusedParams, withoutRefused } from '../refused-params'

const refusal = (fields: unknown) => Object.assign(new Error('invalid_params'), { code: 4001, data: { reason: 'invalid_params', fields } })

describe('a refusal of params', () => {
  it('reads the refused keys', () => {
    expect(refusedParams(refusal(['inline_images']))).toEqual(['inline_images'])
  })

  it('finds no keys in another error', () => {
    expect(refusedParams(new Error('session not found'))).toEqual([])
    expect(refusedParams(Object.assign(new Error('x'), { data: { reason: 'not_found' } }))).toEqual([])
    expect(refusedParams(null)).toEqual([])
  })

  it('takes off a refused key that the request can do without', () => {
    const params = { session_id: 's', defer_history: true, inline_images: false }

    expect(withoutRefused(params, refusal(['inline_images']), ['inline_images'])).toEqual({ session_id: 's', defer_history: true })
  })

  it('keeps the error when a refused key is needed', () => {
    const params = { session_id: 's', inline_images: false }

    expect(withoutRefused(params, refusal(['inline_images', 'session_id']), ['inline_images'])).toBeNull()
    expect(withoutRefused(params, new Error('timeout'), ['inline_images'])).toBeNull()
  })
})
