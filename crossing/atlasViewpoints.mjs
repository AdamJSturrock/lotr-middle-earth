// Orbit presets for the 43° atlas lens. Kilometres from the target, degrees
// above the horizon, degrees from south towards east, pivot lift in km.
// Keep the pivot above the surface so the orbit remains useful on zoom.
export const viewpoints = {
  // Look along the saddles rather than across their enclosing walls. The
  // Silverlode outlet opens a low approach to the tarn from the southeast.
  'high-pass': [7.8, 9, -79, .18],
  'redhorn-pass': [5.8, 9, 74, .23],
  'dimrill-dale': [6.5, 8, 13, .31],
  mirrormere: [4.9, 7, 24, .22],

  // Alternate the lit and shaded faces of the three horns. Low angles
  // separate the crests from the long ridge behind them.
  caradhras: [6.8, 6, 27, .02],
  celebdil: [7.2, 5, 153, .018],
  fanuidhol: [6.6, 4, 124, .03],
  thrihyrne: [9.6, 7, 12, .05],
  'blue-mountains': [9.2, 6, -122, .02],
  'ephel-duath': [11, 6, 110, .12],
  'ered-lithui': [10, 7, -141, .04],

  // Use each river's local tangent. At Rauros the downstream bend comes
  // in from the lower right, with the lake behind the turn in the river.
  'anduin-source': [4.5, 17, 1, .08],
  gladden: [3.6, 9, 81, .12],
  'river-running': [3.4, 12, 14, .048],
  'sarn-gebir': [3.6, 15, -53, .053],
  'nen-hithoel': [19, 18, -6, .154],
  'parth-galen': [11, 18, 81, .075],
  rauros: [12, 22, 44, .11],
  'anduin-delta': [13, 18, 103, .086],
  'grey-havens': [8.4, 11, 116, .095],

  // Higher over the broad wetlands so the channels and reed beds read
  // together. Face the dark mountains beyond the Dead Marshes.
  'gladden-fields': [3.7, 14, 41, .053],
  'dead-marshes': [13, 12, -119, .16],
  'mouths-of-entwash': [8.6, 16, 65, .11],
  swanfleet: [15, 21, -112, .13],

  // Come down to the scale of the channels and the 8.6 m carriageway.
  'fords-of-isen': [1.2, 15, -33, .019],
  'sarn-ford': [1.05, 13, 4, .012],
  'ford-of-bruinen': [1.5, 11, -32, .03],
  'crossings-of-poros': [1.6, 18, -68, .016],
  'great-west-road': [.56, 8, -115, .011],

  'green-hill-country': [2.7, 11, 34, .05],
  'the-water': [1.3, 11, 77, .028],
  'gap-of-rohan': [23, 10, 69, .23],
  harrowdale: [6.2, 8, 152, .18],
  pelennor: [8.6, 7, 79, .1],
};
