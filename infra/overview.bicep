// One page in the portal with the site's visits, speed, errors, memory and database together (docs/AZURE.md Part 7), for the owner's eyes.
// It keeps no data: it draws what the visit counter and Azure's own figures already hold, and reading those is free.
param club string
param environment string
param location string = 'northeurope'
param siteId string
param serverId string
param databaseId string
param tags object

var insightsId = resourceId('Microsoft.Insights/components', 'appi-${club}-${environment}')
var page = loadTextContent('overview.workbook.json')

resource overview 'Microsoft.Insights/workbooks@2023-06-01' = {
  name: guid(resourceGroup().id, 'overview')
  location: location
  kind: 'shared'
  tags: union(tags, { text: uniqueString(page) }) // Azure's dry run cannot see the text itself: this mark says when it changed
  properties: {
    displayName: 'The site at a glance (${environment})'
    category: 'workbook'
    sourceId: insightsId
    serializedData: replace(replace(replace(replace(page, '{{site}}', siteId), '{{server}}', serverId), '{{database}}', databaseId), '{{insights}}', insightsId)
  }
}
