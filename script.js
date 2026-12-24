
// ======================================
// GOOGLE CONFIGURATION
// ======================================

const CONFIG = {

  CLIENT_ID:
    '149418275514-gtvr0vubi1br38d9uv7f2685fi6eonuj.apps.googleusercontent.com',

  FOLDER_ID:
    '1AqcPPwy3mei6WTPecTFhaAS1YpG9Yw5h',

  SPREADSHEET_ID:
    '10ZdMSk3SM_l3cH1Ton3KlyH4zbx26Ecdc4Dq50WmaB8',

  SHEET_NAME: 'urls',

  MAX_RECORDING_SECONDS: 300,

  CHUNK_SIZE: 8 * 1024 * 1024

};

const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/spreadsheets'
].join(' ');


// ======================================
// VARIABLES
// ======================================

let tokenClient;
let accessToken = null;

let cameraStream = null;
let recorder = null;

let recordedChunks = [];

let timerInterval = null;
let recordingStart = 0;

let isUploading = false;

let currentFileName = '';


// ======================================
// HTML ELEMENTS
// ======================================

const connectBtn =
  document.getElementById('connectBtn');

const cameraBtn =
  document.getElementById('cameraBtn');

const startBtn =
  document.getElementById('startBtn');

const stopBtn =
  document.getElementById('stopBtn');

const fileNameInput =
  document.getElementById('fileName');

const preview =
  document.getElementById('preview');

const cameraMessage =
  document.getElementById('cameraMessage');

const timer =
  document.getElementById('timer');

const progress =
  document.getElementById('progress');

const progressText =
  document.getElementById('progressText');

const statusBox =
  document.getElementById('status');


// ======================================
// STATUS DISPLAY
// ======================================

function showStatus(message) {

  statusBox.textContent = message;

}


function showProgress(value) {

  progress.value = value;

  progressText.textContent = value + '%';

}


// ======================================
// GOOGLE AUTHENTICATION
// ======================================

function connectGoogle() {

  if (!window.google?.accounts?.oauth2) {

    showStatus(
      'Google authorization is loading. Please try again.'
    );

    return;

  }

  tokenClient =
    google.accounts.oauth2.initTokenClient({

      client_id: CONFIG.CLIENT_ID,

      scope: SCOPES,

      callback: response => {

        if (response.error) {

          showStatus(
            'Google authorization error: ' +
            response.error
          );

          return;

        }

        accessToken = response.access_token;

        connectBtn.textContent = 'Google Connected';

        cameraBtn.disabled = false;

        showStatus(
          'Google connected successfully. Enter filename and enable back camera.'
        );

      }

    });

  tokenClient.requestAccessToken({
    prompt: 'consent'
  });

}


// ======================================
// CAMERA - BACK CAMERA
// ======================================

async function enableCamera() {

  try {

    if (!navigator.mediaDevices?.getUserMedia) {

      throw new Error(
        'Camera access requires HTTPS or localhost.'
      );

    }

    cameraBtn.disabled = true;

    showStatus(
      'Starting back camera...'
    );

    cameraStream =
      await navigator.mediaDevices.getUserMedia({

        video: {

          facingMode: {
            exact: 'environment'
          },

          width: {
            ideal: 1280
          },

          height: {
            ideal: 720
          }

        },

        audio: false

      });

    preview.srcObject = cameraStream;

    await preview.play();

    cameraMessage.style.display = 'none';

    startBtn.disabled = false;

    showStatus(
      'Back camera ready. Enter filename if not already entered, then start recording.'
    );

  } catch (error) {

    cameraBtn.disabled = false;

    showStatus(
      'Back camera error: ' + error.message
    );

  }

}


// ======================================
// START RECORDING
// ======================================

function startRecording() {

  if (!cameraStream || !accessToken) {

    showStatus(
      'Connect Google and enable the back camera first.'
    );

    return;

  }

  // Validate filename

  const enteredName =
    fileNameInput.value.trim();

  if (!enteredName) {

    showStatus(
      'Please enter a video filename first.'
    );

    fileNameInput.focus();

    return;

  }

  if (!/^[a-zA-Z0-9_-]+$/.test(enteredName)) {

    showStatus(
      'Filename can contain only letters, numbers, hyphens and underscores.'
    );

    fileNameInput.focus();

    return;

  }

  // Keep filename fixed during recording

  currentFileName = enteredName;

  fileNameInput.disabled = true;

  recordedChunks = [];

  timer.textContent = '00:00';

  showProgress(0);


  // Check supported recording format

  const supportedTypes = [

    'video/webm;codecs=vp9',

    'video/webm;codecs=vp8',

    'video/webm'

  ];

  const mimeType = supportedTypes.find(type =>
    MediaRecorder.isTypeSupported(type)
  );

  if (!mimeType) {

    fileNameInput.disabled = false;

    showStatus(
      'Video recording is not supported by this browser.'
    );

    return;

  }


  try {

    recorder = new MediaRecorder(cameraStream, {

      mimeType: mimeType

    });

  } catch (error) {

    fileNameInput.disabled = false;

    showStatus(
      'Could not start recorder: ' + error.message
    );

    return;

  }


  // Collect video data

  recorder.ondataavailable = event => {

    if (event.data && event.data.size > 0) {

      recordedChunks.push(event.data);

    }

  };


  // Recording stopped

  recorder.onstop = async () => {

    clearInterval(timerInterval);

    const videoBlob = new Blob(
      recordedChunks,
      {
        type: mimeType
      }
    );

    recordedChunks = [];

    if (videoBlob.size === 0) {

      showStatus(
        'No video was recorded.'
      );

      fileNameInput.disabled = false;

      startBtn.disabled = false;

      return;

    }

    await saveRecording(videoBlob);

  };


  recorder.onerror = event => {

    clearInterval(timerInterval);

    showStatus(
      'Recording error: ' +
      (event.error?.message || 'Unknown error')
    );

    stopBtn.disabled = true;

    startBtn.disabled = false;

    fileNameInput.disabled = false;

  };


  // Start recording

  recorder.start(1000);

  recordingStart = Date.now();

  startBtn.disabled = true;

  stopBtn.disabled = false;

  cameraBtn.disabled = true;

  showStatus(
    'Recording in progress: ' + currentFileName
  );

  timerInterval = setInterval(
    updateTimer,
    1000
  );

}


// ======================================
// RECORDING TIMER
// ======================================

function updateTimer() {

  const seconds = Math.floor(
    (Date.now() - recordingStart) / 1000
  );

  const minutes = Math.floor(seconds / 60);

  const remaining = seconds % 60;

  timer.textContent =

    String(minutes).padStart(2, '0') +

    ':' +

    String(remaining).padStart(2, '0');


  if (
    seconds >= CONFIG.MAX_RECORDING_SECONDS
  ) {

    stopRecording();

  }

}


// ======================================
// STOP RECORDING
// ======================================

function stopRecording() {

  if (!recorder || recorder.state === 'inactive') {

    return;

  }

  stopBtn.disabled = true;

  clearInterval(timerInterval);

  showStatus(
    'Recording stopped. Preparing your video...'
  );

  recorder.stop();

}


// ======================================
// SAVE RECORDING
// ======================================

async function saveRecording(blob) {

  if (isUploading) {

    return;

  }

  isUploading = true;

  startBtn.disabled = true;

  stopBtn.disabled = true;

  fileNameInput.disabled = true;

  showProgress(0);


  // Use entered filename

  const fileName = currentFileName + '.webm';


  try {

    showStatus(
      'Uploading video to Google Drive...'
    );

    const file = await uploadToDrive(
      blob,
      fileName
    );


    showStatus(
      'Video uploaded. Adding URL to Google Sheet...'
    );


    await appendToSheet(file);


    showProgress(100);

    showStatus(
      'SUCCESS! Video saved to Drive and URL added to urls.'
    );

    timer.textContent = '00:00';

  } catch (error) {

    console.error(error);

    showStatus(
      'ERROR: ' + error.message
    );

  } finally {

    isUploading = false;

    currentFileName = '';

    fileNameInput.disabled = false;

    startBtn.disabled = !cameraStream;

    stopBtn.disabled = true;

  }

}


// ======================================
// GOOGLE DRIVE RESUMABLE UPLOAD
// ======================================

async function uploadToDrive(blob, fileName) {

  const metadata = {

    name: fileName,

    mimeType: blob.type,

    parents: [
      CONFIG.FOLDER_ID
    ]

  };


  const initUrl =

    'https://www.googleapis.com/upload/drive/v3/files' +

    '?uploadType=resumable&fields=id,name,webViewLink';


  const initResponse = await fetch(initUrl, {

    method: 'POST',

    headers: {

      Authorization: 'Bearer ' + accessToken,

      'Content-Type': 'application/json',

      'X-Upload-Content-Type': blob.type,

      'X-Upload-Content-Length': blob.size

    },

    body: JSON.stringify(metadata)

  });


  if (!initResponse.ok) {

    throw new Error(
      'Drive initialization failed: ' +
      await initResponse.text()
    );

  }


  const sessionUrl =
    initResponse.headers.get('Location');


  if (!sessionUrl) {

    throw new Error(
      'Google did not return an upload session URL.'
    );

  }


  let offset = 0;


  while (offset < blob.size) {

    const end = Math.min(

      offset + CONFIG.CHUNK_SIZE,

      blob.size

    );

    const chunk = blob.slice(offset, end);


    const response = await fetch(sessionUrl, {

      method: 'PUT',

      headers: {

        'Content-Range':
          `bytes ${offset}-${end - 1}/${blob.size}`

      },

      body: chunk

    });


    if (response.status === 308) {

      const receivedRange =
        response.headers.get('Range');


      if (receivedRange) {

        const match =
          receivedRange.match(/bytes=0-(\d+)/);

        if (!match) {

          throw new Error(
            'Invalid upload progress response.'
          );

        }

        offset = Number(match[1]) + 1;

      } else {

        throw new Error(
          'Google has not confirmed receipt of the upload chunk.'
        );

      }

    } else if (response.ok) {

      const uploadedFile = await response.json();

      if (!uploadedFile.id) {

        throw new Error(
          'Drive did not return a file ID.'
        );

      }

      showProgress(100);

      return uploadedFile;

    } else {

      throw new Error(
        'Drive upload failed: ' +
        await response.text()
      );

    }


    const percentage = Math.round(
      offset / blob.size * 100
    );

    showProgress(percentage);

    showStatus(
      'Uploading video: ' + percentage + '%'
    );

  }


  throw new Error(
    'Upload ended without a completed file response.'
  );

}


// ======================================
// GOOGLE SHEETS
// ======================================

async function appendToSheet(file) {

  const baseUrl =

    'https://sheets.googleapis.com/v4/spreadsheets/' +

    CONFIG.SPREADSHEET_ID +

    '/values/';


  const headerRange = encodeURIComponent(

    "'" + CONFIG.SHEET_NAME + "'!A1:D1"

  );


  // Check whether headers exist

  const checkResponse = await fetch(

    baseUrl + headerRange,

    {

      headers: {

        Authorization: 'Bearer ' + accessToken

      }

    }

  );


  if (!checkResponse.ok) {

    throw new Error(
      'Cannot access the urls tab: ' +
      await checkResponse.text()
    );

  }


  const existing = await checkResponse.json();


  // Create headers if empty

  if (
    !existing.values ||
    existing.values.length === 0
  ) {

    const headerResponse = await fetch(

      baseUrl + headerRange +
      '?valueInputOption=RAW',

      {

        method: 'PUT',

        headers: {

          Authorization: 'Bearer ' + accessToken,

          'Content-Type': 'application/json'

        },

        body: JSON.stringify({

          values: [[

            'Date & Time',

            'Video Name',

            'Video URL',

            'File ID'

          ]]

        })

      }

    );


    if (!headerResponse.ok) {

      throw new Error(
        'Could not create Sheet headers: ' +
        await headerResponse.text()
      );

    }

  }


  // Append recording details

  const appendRange = encodeURIComponent(

    "'" + CONFIG.SHEET_NAME + "'!A:D"

  );


  const appendResponse = await fetch(

    baseUrl + appendRange +

    ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',

    {

      method: 'POST',

      headers: {

        Authorization: 'Bearer ' + accessToken,

        'Content-Type': 'application/json'

      },

      body: JSON.stringify({

        values: [[

          new Date().toLocaleString(),

          file.name,

          file.webViewLink ||

            'https://drive.google.com/file/d/' +

            file.id + '/view',

          file.id

        ]]

      })

    }

  );


  if (!appendResponse.ok) {

    throw new Error(

      'Video uploaded, but Sheet update failed: ' +

      await appendResponse.text()

    );

  }


  return await appendResponse.json();

}


// ======================================
// BUTTON EVENTS
// ======================================

connectBtn.addEventListener(

  'click',

  connectGoogle

);


cameraBtn.addEventListener(

  'click',

  enableCamera

);


startBtn.addEventListener(

  'click',

  startRecording

);


stopBtn.addEventListener(

  'click',

  stopRecording

);
