const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const { loadWithStubs, createLogger } = require('./helpers/load-with-stubs')
const { createFakeBling } = require('./helpers/fakes')

const chave = '35260712345678000199550010000001231000001234'
const nfe = {
  id: 77,
  numero: '000123',
  serie: 1,
  situacao: 5,
  chaveAcesso: chave,
  dataEmissao: '2026-12-28 09:12:00'
}

describe('order-to-ecomplus: nota fiscal do pedido', () => {
  const setup = (response = { data: nfe }) => {
    const log = createLogger()
    const fake = createFakeBling([['/nfe/77', response]])
    const parseOrder = loadWithStubs('./lib/integration/parsers/order-to-ecomplus/index', {
      './context': { logger: log.logger }
    })
    const run = (shippingLines, order = {}) => parseOrder(
      { numero: 10, numeroLoja: '1042', notaFiscal: { id: 77 }, ...order },
      shippingLines, new fake.FakeBling(), 1
    )
    return { run, log, calls: fake.calls }
  }

  it('busca a nota pelo ID e grava número, série, chave e emissão', async () => {
    const { run } = setup()
    const { shipping_lines: [line] } = await run([{ _id: 'l1' }])
    assert.deepEqual(line.invoices, [{
      number: '000123',
      access_key: chave,
      serial_number: '1',
      issued_at: '2026-12-28T12:12:00.000Z'
    }])
  })

  it('completa a chave da nota digitada sem zeros à esquerda, sem duplicar', async () => {
    const { run } = setup()
    const { shipping_lines: [line] } = await run([{ invoices: [{ number: '123', link: 'https://nota.test' }] }])
    assert.equal(line.invoices.length, 1)
    assert.equal(line.invoices[0].number, '123')
    assert.equal(line.invoices[0].access_key, chave)
    assert.equal(line.invoices[0].link, 'https://nota.test')
  })

  it('não consulta o Bling se a nota já está completa, não existe ou o pedido não tem número da loja', async () => {
    const { run, calls } = setup()
    assert.deepEqual(await run([{ invoices: [{ number: '9', access_key: chave }] }]), {})
    assert.deepEqual(await run([{}], { notaFiscal: { id: 0 } }), {})
    assert.deepEqual(await run([{}], { notaFiscal: undefined }), {})
    assert.deepEqual(await run([{}], { numeroLoja: '' }), {})
    assert.deepEqual(calls, [])
  })

  it('ignora nota não autorizada, cancelada ou sem chave', async () => {
    for (const change of [{ situacao: 1 }, { situacao: 2 }, { situacao: 4 }, { chaveAcesso: '' }]) {
      const { run } = setup({ data: { ...nfe, ...change } })
      assert.deepEqual(await run([{}]), {})
    }
  })

  it('erro ao buscar a nota não perde o rastreio do pedido', async () => {
    const err = new Error('Forbidden')
    err.response = { status: 403 }
    const { run, log } = setup(err)
    const result = await run([{}], { transporte: { volumes: [{ codigoRastreamento: 'AA1' }] } })
    assert.equal(result.shipping_lines[0].tracking_codes[0].code, 'AA1')
    assert.equal(result.shipping_lines[0].invoices, undefined)
    assert.match(log.lines[0], /\[ORDER_INVOICE\] pedido=1042 nota=77 erro=403/)
  })

  it('data de emissão inválida não impede a gravação', async () => {
    const { run } = setup({ data: { ...nfe, dataEmissao: '0000-00-00 00:00:00' } })
    const { shipping_lines: [line] } = await run([{}])
    assert.equal('issued_at' in line.invoices[0], false)
  })
})
