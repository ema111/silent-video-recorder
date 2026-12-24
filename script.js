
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

let ffmpeg = null;
let ffmpegLoading = null;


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
// STATUS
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
          'Google connected. Enter filename and enable back camera.'
        );

      }

    });

  tokenClient.requestAccessToken({
    prompt: 'consent'
  });

}


// ======================================
// BACK CAMERA
// ======================================

async function enableCamera() {

  try {

    if (!navigator.mediaDevices?.getUserMedia) {

      throw new Error(
        'Camera requires HTTPS or localhost.'
      );

    }

    cameraBtn.disabled = true;

    showStatus('Starting back camera...');

    cameraStream =
      await navigator.mediaDevices.getUserMedia({

        video: {

          facingMode: {
            ideal: 'environment'
          },

          width: {
            ideal: 1920
          },

          height: {
            ideal: 1080
          }

        },

        audio: false

      });

    preview.srcObject = cameraStream;

    await preview.play();

    cameraMessage.style.display = 'none';

    startBtn.disabled = false;

    showStatus(
      'Back camera ready. Enter filename and start recording.'
    );

  } catch (error) {

    cameraBtn.disabled = false;

    showStatus(
      'Camera error: ' + error.message
    );

  }

}


// ======================================
// LOAD FFMPEG
// ======================================

async function loadFFmpeg() {

  if (ffmpeg) {
    return ffmpeg;
  }

  if (ffmpegLoading) {
    return ffmpegLoading;
  }

  ffmpegLoading = (async () => {

    const { FFmpeg } = await import(
      'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/index.js'
    );

    const { toBlobURL } = await import(
      'https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.2/dist/esm/index.js'
    );

    const instance = new FFmpeg();

    const baseURL =
      'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd';

    showStatus('Loading MP4 conversion engine...');

    await instance.load({

      coreURL: await toBlobURL(
        `${baseURL}/ffmpeg-core.js`,
        'text/javascript'
      ),

      wasmURL: await toBlobURL(
        `${baseURL}/ffmpeg-core.wasm`,
        'application/wasm'
      )

    });

    ffmpeg = instance;

    return instance;

  })();

  try {

    return await ffmpegLoading;

  } catch (error) {

    ffmpegLoading = null;

    throw error;

  }

}


// ======================================
// CONVERT VIDEO TO GENUINE MP4
// ======================================

async function convertToMP4(blob, mimeType) {

  const engine = await loadFFmpeg();

  showStatus(
    'Converting video to MP4. Please wait...'
  );

  const extension =
    mimeType.toLowerCase().includes('mp4')
      ? 'mp4'
      : 'webm';

  const inputName = 'input.' + extension;

  const outputName = 'output.mp4';

  try {

    await engine.writeFile(

      inputName,

      new Uint8Array(
        await blob.arrayBuffer()
      )

    );

    const result = await engine.exec([

      '-i', inputName,

      '-map', '0:v:0',

      '-an',

      '-c:v', 'libx264',

      '-preset', 'ultrafast',

      '-crf', '23',

      '-pix_fmt', 'yuv420p',

      '-movflags', '+faststart',

      outputName

    ]);

    if (result !== 0) {

      throw new Error(
        'FFmpeg could not convert the recording.'
      );

    }

    const output = await engine.readFile(
      outputName
    );

    if (!output || output.length === 0) {

      throw new Error(
        'Converted MP4 file is empty.'
      );

    }

    return new Blob(

      [output],

      {
        type: 'video/mp4'
      }

    );

  } finally {

    try {
      await engine.deleteFile(inputName);
    } catch (error) {}

    try {
      await engine.deleteFile(outputName);
    } catch (error) {}

  }

}


// ======================================
// START RECORDING
// ======================================

function startRecording() {

  if (!cameraStream || !accessToken) {

    showStatus(
      'Connect Google and enable camera first.'
    );

    return;

  }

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

  currentFileName = enteredName;

  fileNameInput.disabled = true;

  recordedChunks = [];

  timer.textContent = '00:00';

  showProgress(0);


  // Supported recording formats

  const supportedTypes = [

    'video/mp4;codecs=avc1.42E01E',

    'video/mp4',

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
      'This browser does not support the required video recording formats.'
    );

    return;

  }


  try {

    recorder = new MediaRecorder(

      cameraStream,

      {

        mimeType: mimeType

      }

    );

  } catch (error) {

    fileNameInput.disabled = false;

    showStatus(
      'Recorder error: ' + error.message
    );

    return;

  }


  // Collect video chunks

  recorder.ondataavailable = event => {

    if (event.data && event.data.size > 0) {

      recordedChunks.push(event.data);

    }

  };


  // Stop and process recording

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

      showStatus('No video was recorded.');

      fileNameInput.disabled = false;

      startBtn.disabled = false;

      return;

    }

    startBtn.disabled = true;

    stopBtn.disabled = true;

    try {

      const mp4Blob = await convertToMP4(
        videoBlob,
        mimeType
      );

      await saveRecording(mp4Blob);

    } catch (error) {

      console.error(error);

      showStatus(
        'MP4 conversion failed: ' + error.message
      );

      currentFileName = '';

      fileNameInput.disabled = false;

      startBtn.disabled = false;

    }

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

    currentFileName = '';

  };


  // Begin recording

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
// TIMER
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
    'Recording stopped. Preparing video...'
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

  if (blob.type !== 'video/mp4') {

    throw new Error(
      'The final video is not MP4.'
    );

  }

  isUploading = true;

  startBtn.disabled = true;

  stopBtn.disabled = true;

  fileNameInput.disabled = true;

  showProgress(0);

  const fileName =
    currentFileName + '.mp4';

  try {

    showStatus(
      'Uploading MP4 video to Google Drive...'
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
      'SUCCESS! MP4 saved to Drive and URL added to urls.'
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
// GOOGLE DRIVE UPLOAD
// ======================================

async function uploadToDrive(blob, fileName) {

  const metadata = {

    name: fileName,

    mimeType: 'video/mp4',

    parents: [
      CONFIG.FOLDER_ID
    ]

  };

  const initUrl =

    'https://www.googleapis.com/upload/drive/v3/files' +

    '?uploadType=resumable&fields=id,name,webViewLink';


  // Initialize upload

  const initResponse = await fetch(initUrl, {

    method: 'POST',

    headers: {

      Authorization: 'Bearer ' + accessToken,

      'Content-Type': 'application/json',

      'X-Upload-Content-Type': 'video/mp4',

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
      'Google did not return upload session URL.'
    );

  }

  let offset = 0;

  while (offset < blob.size) {

    const end = Math.min(

      offset + CONFIG.CHUNK_SIZE,

      blob.size

    );

    const chunk = blob.slice(
      offset,
      end
    );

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
          'Google has not confirmed the uploaded chunk.'
        );

      }

    } else if (response.ok) {

      const uploadedFile =
        await response.json();

      if (!uploadedFile.id) {

        throw new Error(
          'Drive did not return file ID.'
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
      'Uploading MP4: ' + percentage + '%'
    );

  }

  throw new Error(
    'Upload ended without completed file response.'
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


  // Check existing headers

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
      'Cannot access urls tab: ' +
      await checkResponse.text()
    );

  }

  const existing = await checkResponse.json();


  // Create headers if needed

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


  // Append video details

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
