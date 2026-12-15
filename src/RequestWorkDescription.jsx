export default function RequestWorkDescription({row}) {
  return <section className="request-work-description" aria-label={`Trabajo solicitado en la solicitud ${row.id}`}>
    <strong>Trabajo solicitado</strong>
    <p tabIndex={0}>{row.request_data.description || 'Sin descripción registrada.'}</p>
  </section>
}
