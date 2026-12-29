// Emails to whoever owns the subscription when the site or its database stops, fails or fills up. Free: Azure watches the first ten figures for
// nothing, these are eight, and the emails and Microsoft's own notices cost nothing (price list read 2026-12-23). The words are what the owner reads.
param club string
param siteId string
param serverId string
param databaseId string
param tags object

type rule = {
  name: string
  on: string
  metric: string
  how: 'Average' | 'Maximum' | 'Total'
  is: 'GreaterThan' | 'LessThan'
  limit: int
  @description('Over how long, and how often it is asked.')
  over: string
  every: string
  @description('0 the worst.')
  severity: int
  says: string
}

// The limits come from what the test site did: memory 74-82%, the processor 66% at most over a quarter of an hour.
var rules rule[] = [
  {
    name: 'Site-ul clubului nu raspunde'
    on: siteId, metric: 'HealthCheckStatus', how: 'Average', is: 'LessThan', limit: 60, over: 'PT5M', every: 'PT5M', severity: 0
    says: 'Azure intreaba serverul in fiecare minut si nu primeste raspuns. Deschide site-ul. Daca nu merge, scrie-i lui Claude: site-ul nu raspunde.'
  }
  {
    name: 'Site-ul clubului da erori'
    on: siteId, metric: 'Http5xx', how: 'Total', is: 'GreaterThan', limit: 10, over: 'PT15M', every: 'PT5M', severity: 1
    says: 'Peste 10 erori in 15 minute. Deschide site-ul si incearca o inscriere. Daca nu merge, scrie-i lui Claude: site-ul da erori.'
  }
  {
    name: 'Serverul site-ului are memoria plina'
    on: serverId, metric: 'MemoryPercentage', how: 'Average', is: 'GreaterThan', limit: 92, over: 'PT15M', every: 'PT5M', severity: 2
    says: 'Memoria e peste 92% de un sfert de ora; de obicei e 75-82%. Site-ul inca merge. Scrie-i lui Claude: memoria.'
  }
  {
    name: 'Serverul site-ului e la maximum'
    on: serverId, metric: 'CpuPercentage', how: 'Average', is: 'GreaterThan', limit: 90, over: 'PT15M', every: 'PT5M', severity: 2
    says: 'Procesorul e plin de un sfert de ora: site-ul merge greu. In ziua in care se deschid inscrierile ajuta un server mai mare pentru o zi, cam 2 euro. Scrie-i lui Claude: procesorul.'
  }
  {
    name: 'Baza de date nu raspunde'
    on: databaseId, metric: 'is_db_alive', how: 'Maximum', is: 'LessThan', limit: 1, over: 'PT5M', every: 'PT1M', severity: 0
    says: 'Baza de date a site-ului nu raspunde de 5 minute: nu merg inscrierile. Scrie-i lui Claude: baza nu raspunde.'
  }
  {
    name: 'Baza de date se umple'
    on: databaseId, metric: 'storage_percent', how: 'Average', is: 'GreaterThan', limit: 80, over: 'PT1H', every: 'PT30M', severity: 2
    says: 'Spatiul bazei de date e ocupat peste 80%. Azure il mareste singur, dar costa in plus. Scrie-i lui Claude: baza se umple.'
  }
  {
    name: 'Baza de date nu mai are putere de rezerva'
    on: databaseId, metric: 'cpu_credits_remaining', how: 'Average', is: 'LessThan', limit: 20, over: 'PT15M', every: 'PT5M', severity: 2
    says: 'Baza de date a muncit mult si a ramas fara rezerva: de acum merge incet. Scrie-i lui Claude: creditele bazei.'
  }
  {
    name: 'Baza de date are prea multe conexiuni'
    on: databaseId, metric: 'active_connections', how: 'Average', is: 'GreaterThan', limit: 28, over: 'PT15M', every: 'PT5M', severity: 2
    says: 'Peste 28 de conexiuni din 35: urmatoarele pot fi refuzate. Scrie-i lui Claude: conexiunile.'
  }
]

// By the role, not by address: no code to type, and a new owner is told by itself.
resource owners 'Microsoft.Insights/actionGroups@2023-01-01' = {
  name: 'ag-${club}'
  location: 'Global'
  tags: tags
  properties: {
    enabled: true
    groupShortName: loadJsonContent('../club/club.json', 'shortName')
    armRoleReceivers: [{ name: 'proprietari', roleId: '8e3af657-a8ff-443c-a75c-2fe8c4bcb635', useCommonAlertSchema: false }]
  }
}

resource alert 'Microsoft.Insights/metricAlerts@2018-03-01' = [for one in rules: {
  name: one.name
  location: 'global'
  tags: tags
  properties: {
    description: one.says
    severity: one.severity
    enabled: true
    autoMitigate: true
    scopes: [one.on]
    windowSize: one.over
    evaluationFrequency: one.every
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [{
        criterionType: 'StaticThresholdCriterion'
        name: 'cond0'
        metricName: one.metric
        operator: one.is
        threshold: one.limit
        timeAggregation: one.how
      }]
    }
    actions: [{ actionGroupId: owners.id }]
  }
}]

// Microsoft's own notices: an outage, a security matter, or something it asks to be done, in the places the club uses.
resource notices 'Microsoft.Insights/activityLogAlerts@2020-10-01' = {
  name: 'Azure are o problema'
  location: 'Global'
  tags: tags
  properties: {
    enabled: true
    scopes: [subscription().id]
    description: 'Anunt de la Microsoft despre serviciile folosite de site: o pana, o problema de securitate sau ceva de facut. Trimite-i lui Claude emailul.'
    condition: {
      allOf: [
        { field: 'category', equals: 'ServiceHealth' }
        { anyOf: [
            { field: 'properties.incidentType', equals: 'Incident' }
            { field: 'properties.incidentType', equals: 'Security' }
            { field: 'properties.incidentType', equals: 'ActionRequired' }
          ] }
        { field: 'properties.impactedServices[*].ImpactedRegions[*].RegionName', containsAny: ['Poland Central', 'North Europe', 'Germany West Central', 'Global'] }
      ]
    }
    actions: { actionGroups: [{ actionGroupId: owners.id }] }
  }
}
