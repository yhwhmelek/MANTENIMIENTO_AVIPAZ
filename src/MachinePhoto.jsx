import AuthenticatedPhoto from './AuthenticatedPhoto'

export default function MachinePhoto({apiUrl, token, machineId, name, fallback}) {
  if (!machineId) return null
  return <AuthenticatedPhoto key={machineId} apiUrl={apiUrl} token={token} path={`/maquinas/${machineId}/imagen`} label={`Foto de máquina: ${name || machineId}`} fallback={fallback} />
}
