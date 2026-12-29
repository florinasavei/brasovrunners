using 'environment.bicep'

param environment = 'qa'
param databaseLocation = 'northeurope' // made before the site was in Warsaw; Azure cannot move a server
param ownServer = false
param visits = true
param before = {
  deployRight: '355dc1fe-da24-406c-a3ae-00fe30168323'
  visitsRight: '8d0a0b41-d891-4ac2-b96b-6c4a5906d4fc'
  databaseDoor: 'AllowAll_2026-12-17_13-2-57'
}
param databasePassword = readEnvironmentVariable('INFRA_DATABASE_PASSWORD', '')
