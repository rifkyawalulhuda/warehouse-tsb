export const map = {
  'map.imageFailedTitle': 'Floor plan failed to load',
  'map.imageFailedBody':
    'Check your connection and reload the page. Dock markers stay hidden until the image is available so they cannot point at the wrong place.',
  'map.title': 'Live Map',
  'map.description':
    'Dock positions and the trucks being served, on the warehouse floor plan.',
  'map.loading': 'Loading map...',
  'map.emptySr': 'Map not available yet',

  'map.warehouse': 'Warehouse',
  'map.warehouseAria': 'Choose warehouse',
  'map.noWarehouseTitle': 'No warehouse yet',
  'map.noWarehouseBody':
    'Add a warehouse in Master Data before viewing the map.',

  'map.noMapTitle': 'This warehouse has no floor plan yet',
  'map.noMapBody':
    'Upload a floor plan image in Master Data → Map. Docks can then be placed on top of it.',
  'map.noDocksTitle': 'No docks yet',
  'map.noDocksBody':
    'Add docks in Master Data, then place their points on the map.',
  'map.noPlacedTitle': 'No docks placed on the map',
  'map.noPlacedBody':
    'All docks exist, but none has a point yet. Place them in Master Data → Map.',

  'map.alt': 'Floor plan of {name}',
  'map.staleWarning':
    'The floor plan image changed since the dock points were last verified. Points may be off.',
  'map.staleAction': 'Open map editor',
  'map.unplaced': '{count} docks not placed on the map',
  'map.unplacedHint':
    'They can still be assigned; they just do not appear on the map.',

  'map.zone.LOADING': 'Loading area',
  'map.zone.UNLOADING': 'Unloading area',
  'map.zone.PARKING': 'Parking area',
  'map.zone.QUEUE': 'Queue area',
  'map.zone.OTHER': 'Other area',

  'map.state.available': 'Available',
  'map.state.occupied': 'Occupied',
  'map.state.maintenance': 'Maintenance',
  'map.state.mine': 'Your truck',
  'map.legendAria': 'Map marker legend',

  'map.summary':
    '{available} available · {occupied} occupied · {maintenance} maintenance',
  'map.summaryCustomer': '{available} available · {occupied} occupied',

  'map.markerAria': 'Dock {code}, {state}',
  'map.markerAriaMine': 'Dock {code}, your truck, {state}',
  'map.markerAriaOccupied': 'Dock {code}, occupied by another truck',

  'map.panel.title': 'Dock {code}',
  'map.panel.close': 'Close panel',
  'map.panel.empty': 'No truck at this dock.',
  'map.panel.maintenance': 'This dock is under maintenance.',
  'map.panel.code': 'Booking code',
  'map.panel.plate': 'Plate',
  'map.panel.driver': 'Driver',
  'map.panel.customer': 'Customer',
  'map.panel.truck': 'Truck type',
  'map.panel.activity': 'Activity',
  'map.panel.window': 'Schedule',
  'map.panel.since': 'Since {time}',
  'map.panel.start': 'Start process',
  'map.panel.finish': 'Finish',
  'map.panel.viewBooking': 'View booking',

  'map.customer.mineTitle': 'Your truck is at this dock',
  'map.customer.mineBody': 'Your dock is highlighted on the map.',
  'map.customer.noTruck': 'No truck of yours at this warehouse today.',
  'map.customer.occupiedOther': 'Occupied',

  'map.confirmStartTitle': 'Start the process at this dock?',
  'map.confirmFinishTitle': 'Finish this process?',
  'map.confirmStartBody':
    'The start time is recorded as now and the dock is marked as in use.',
  'map.confirmFinishBody':
    'The finish time is recorded and the dock is freed for the next truck.',
  'map.confirmStart': 'Yes, start process',
  'map.confirmFinish': 'Yes, finish',
  'map.cancel': 'Cancel',
  'map.startToast': 'Process started',
  'map.finishToast': 'Process finished, dock is free again',
}
