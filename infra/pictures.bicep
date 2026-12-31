// Where the site's pictures are kept (SETUP.md § 53): one container whose files anybody may open and nobody may list, and in which only the site writes,
// as the identity it already carries. Paid from the club's credit: about 2 cents a gigabyte a month, and nothing while it is empty.
// With `private` it is the club's archive of photographs instead (SETUP.md § 54): an account of its own that shows nobody anything, so that no
// mistake in the public one can open it. The site alone reads it, for its Administrators.
param club string
param environment string
param location string
param writerName string
param private bool = false
param tags object

var container = private ? 'private-photos' : 'pictures'
var keptAfterDeletion = private ? { enabled: true, days: 7 } : { enabled: false } // a public picture that is deleted is deleted; an original can be brought back for a week

resource writer 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' existing = { name: writerName }

resource account 'Microsoft.Storage/storageAccounts@2024-01-01' = {
  name: take('st${private ? 'p' : ''}${replace(club, '-', '')}${uniqueString(resourceGroup().id, environment)}', 24) // one name in all of Azure, 24 letters at most
  location: location
  tags: tags
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    accessTier: 'Hot'
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: !private // the pictures are the site's public ones
    allowSharedKeyAccess: false // no key opens it: only an identity with a right
  }

  resource blobs 'blobServices' = {
    name: 'default'
    properties: {
      deleteRetentionPolicy: keptAfterDeletion
      containerDeleteRetentionPolicy: keptAfterDeletion
    }

    resource pictures 'containers' = {
      name: container
      properties: { publicAccess: private ? 'None' : 'Blob' } // each file by its address; the list stays closed
    }
  }
}

var blobContributor = 'ba92f5b4-2d11-453d-a403-e96b0029c9fe'
resource mayWrite 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(account::blobs::pictures.id, writer.id, blobContributor)
  scope: account::blobs::pictures
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', blobContributor)
    principalId: writer.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

@description('What goes into the site\'s AZURE_PICTURES_BASE_URL, or into AZURE_PRIVATE_PHOTOS_BASE_URL for the private one.')
output base string = '${account.properties.primaryEndpoints.blob}${container}'
