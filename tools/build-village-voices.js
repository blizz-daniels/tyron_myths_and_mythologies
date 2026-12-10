// Run with cscript.exe //nologo //E:JScript tools/build-village-voices.js
var files = new ActiveXObject('Scripting.FileSystemObject');
var tools = files.GetParentFolderName(WScript.ScriptFullName);
var output = files.BuildPath(files.GetParentFolderName(tools), 'public\\assets\\audio');
if (!files.FolderExists(output)) files.CreateFolder(output);
var speech = new ActiveXObject('SAPI.SpVoice');
var voices = speech.GetVoices();
var david;
var zira;
for (var i = 0; i < voices.Count; i += 1) {
  var voice = voices.Item(i);
  if (voice.GetDescription().indexOf('David') >= 0) david = voice;
  if (voice.GetDescription().indexOf('Zira') >= 0) zira = voice;
}
if (!david || !zira) throw new Error('The David and Zira English desktop voices are required to rebuild these WAVs.');

var greetings = [
  ['elder', david, -3, 'Ah, Martheous. A word, please.'],
  ['worker', david, 2, 'Morning! Have you a moment?'],
  ['villager', zira, 0, 'Hello, dear. Good to see you.'],
  ['mechanic', david, 1, 'Hm? Mind the pressure valve.'],
  ['merchant', david, -1, 'Ah, welcome. Looking for something?'],
  ['guard', david, -2, 'Good day. Keep to the road.']
];
for (var index = 0; index < greetings.length; index += 1) {
  var greeting = greetings[index];
  var stream = new ActiveXObject('SAPI.SpFileStream');
  stream.Open(files.BuildPath(output, 'voice-' + greeting[0] + '.wav'), 3, false);
  try {
    speech.Voice = greeting[1];
    speech.Rate = greeting[2];
    speech.AudioOutputStream = stream;
    speech.Speak(greeting[3], 0);
  } finally {
    stream.Close();
  }
}
