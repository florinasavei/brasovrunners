using 'environment.bicep'

param environment = 'production'
param alerts = true
param visits = true
param pictures = true
param privatePhotos = true
param before = {
  deployRight: 'a5ed73cf-52d0-451e-b8b1-95de8167d58b'
}
param databasePassword = readEnvironmentVariable('INFRA_DATABASE_PASSWORD', '')
