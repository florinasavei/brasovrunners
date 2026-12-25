// The visit counter behind «SEO» → «Vizitatori» (docs/AZURE.md Part 7). It costs nothing and is kept that way: the first 5 GB a month are free and
// the workspace stops taking data in at its daily cap. No alert, web test or other resource's log goes in here: each of those is billed.
param club string
param environment string
param location string = 'northeurope'
param readerName string
param readerRight string?
param tags object

resource logs 'Microsoft.OperationalInsights/workspaces@2025-07-01' = {
  name: 'log-${club}-${environment}'
  location: location
  tags: tags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
    workspaceCapping: { dailyQuotaGb: json(environment == 'production' ? '0.05' : '0.023') } // 0.023 is the least Azure takes
  }
}

resource insights 'Microsoft.Insights/components@2020-02-02' = {
  name: 'appi-${club}-${environment}'
  location: location
  kind: 'web'
  tags: tags
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logs.id
    IngestionMode: 'LogAnalytics'
    RetentionInDays: 90
    DisableIpMasking: false // stays: Azure writes zeros over the address it finds a visit's town from, as the privacy notice says (§1138)
  }
}

// Who may read it: the site itself, with no password.
resource reader 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' = {
  name: readerName
  location: location
  tags: tags
  properties: { isolationScope: 'None' }
}

var readerRole = 'acdd72a7-3385-48ef-bd42-f606fba81ae7'
resource mayRead 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: readerRight ?? guid(insights.id, reader.id, readerRole)
  scope: insights
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', readerRole)
    principalId: reader.properties.principalId
    principalType: 'ServicePrincipal'
  }
}
