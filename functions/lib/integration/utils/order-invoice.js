const { logger } = require('../../../context')

// https://developer.bling.com.br/referencia#/Notas%20Fiscais%20Eletr%C3%B4nicas
// 5: Autorizada, 6: Emitida DANFE
const ISSUED_INVOICE_STATUSES = [5, 6]

// a nota pode ter sido digitada no painel sem os zeros à esquerda
const parseInvoiceNumber = number => String(number || '').trim().replace(/^0+/, '')

const parseIssueDate = dataEmissao => {
  // horário de Brasília, sem fuso na resposta do Bling
  const date = new Date(`${String(dataEmissao || '').trim().replace(' ', 'T')}-03:00`)
  return date.getTime() > 0 ? date.toISOString() : undefined
}

/*
  `GET /pedidos/vendas/{id}` só retorna o ID da nota (`notaFiscal.id`): número, série e
  chave de acesso precisam ser buscados em `GET /nfe/{id}`.
  Retorna `true` se alterou a linha de entrega. Falha na busca não impede a atualização do pedido.
*/
const setOrderInvoice = async (blingOrder, shippingLine, bling, storeId) => {
  const invoiceId = blingOrder.notaFiscal && blingOrder.notaFiscal.id
  // sem `numeroLoja` o pedido foi encontrado pelo número interno do Bling e pode ser outro
  if (!(invoiceId > 0) || !blingOrder.numeroLoja) {
    return false
  }
  const invoices = shippingLine.invoices || []
  if (invoices.some(({ number, access_key: accessKey }) => number && accessKey)) {
    return false
  }

  let blingInvoice
  try {
    const { data: { data } } = await bling.get(`/nfe/${invoiceId}`)
    blingInvoice = data
  } catch (err) {
    const status = err.response && err.response.status
    logger.warn(`#${storeId} [ORDER_INVOICE] pedido=${blingOrder.numeroLoja} nota=${invoiceId} erro=${status || err.message}`)
    return false
  }
  if (
    !blingInvoice ||
    !blingInvoice.numero ||
    !blingInvoice.chaveAcesso ||
    !ISSUED_INVOICE_STATUSES.includes(Number(blingInvoice.situacao))
  ) {
    return false
  }

  const invoice = {
    number: String(blingInvoice.numero),
    access_key: String(blingInvoice.chaveAcesso)
  }
  if (blingInvoice.serie !== undefined && blingInvoice.serie !== null && blingInvoice.serie !== '') {
    invoice.serial_number = String(blingInvoice.serie)
  }
  const issuedAt = parseIssueDate(blingInvoice.dataEmissao)
  if (issuedAt) {
    invoice.issued_at = issuedAt
  }

  const savedInvoice = invoices.find(({ number }) => {
    return parseInvoiceNumber(number) === parseInvoiceNumber(invoice.number)
  })
  if (savedInvoice) {
    // mantém o que o lojista já preencheu e completa o que falta
    Object.assign(savedInvoice, { ...invoice, ...savedInvoice, access_key: invoice.access_key })
  } else {
    invoices.push(invoice)
  }
  shippingLine.invoices = invoices
  return true
}

module.exports = { setOrderInvoice }
