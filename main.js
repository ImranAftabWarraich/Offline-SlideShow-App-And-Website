//Document ready function
document.addEventListener('DOMContentLoaded', function() {
  // Initialize 3D environment
  initThreeJS();
  
  // Variables to hold captured image and state
  let capturedImage = null;
  let cameraStream = null;
  let usingFrontCamera = true; // Track which camera is being used
  
  // Video recording variables
  let isRecording = false;
  let mediaRecorder = null;
  let recordedChunks = [];
  let recordingTimer = null;
  let recordingDuration = 0;
  const maxRecordingTime = 30; // Maximum recording time in seconds
  
  // DOM Elements
  const previewContainer = document.getElementById('preview-container');
  const cameraFeed = document.getElementById('camera-feed');
  const captureBtn = document.getElementById('capture-btn');
  const uploadBtn = document.getElementById('upload-btn');
  const retakeBtn = document.getElementById('retake-btn');
  const switchCameraBtn = document.getElementById('switch-camera-btn');
  const recordBtn = document.getElementById('record-btn');
  const timerDisplay = document.getElementById('timer-display');
  const countdown = document.getElementById('countdown');
  const flash = document.getElementById('flash');
  const gallery = document.getElementById('gallery');
  const successModal = document.getElementById('success-modal');
  const uploadedImage = document.getElementById('uploaded-image');
  const uploadedImageContainer = document.getElementById('uploaded-image-container');
  const imageUrlInput = document.getElementById('image-url');
  const closeModalBtn = document.getElementById('close-modal');
  const errorToast = document.getElementById('error-toast');
  const loadingScreen = document.getElementById('loading-screen');
  const fileInput = document.getElementById('file-input');
  const uploadFromDeviceBtn = document.getElementById('upload-from-device');
  
  // Load existing images from gallery
  loadGallery();

  // Trigger file input when the "Upload from Device" button is clicked
  uploadFromDeviceBtn.addEventListener('click', () => {
    fileInput.click();
  });

  // Handle file selection
  fileInput.addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = document.createElement('img');
        img.src = e.target.result;
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'cover';

        // Replace the camera feed with the uploaded image
        cameraFeed.innerHTML = '';
        cameraFeed.appendChild(img);

        // Store the captured image
        capturedImage = e.target.result;
        uploadBtn.dataset.mediaType = 'image';

        // Enable upload and retake buttons
        uploadBtn.disabled = false;
        retakeBtn.disabled = false;
        captureBtn.disabled = true;
        switchCameraBtn.disabled = true;
        recordBtn.disabled = true;
      };
      reader.readAsDataURL(file);
    }
  });

  // Load existing images from the server
  function loadGallery() {
    fetch('/api/images')
      .then(response => response.json())
      .then(data => {
        if (data.success && data.images.length > 0) {
          const galleryContainer = document.querySelector('.gallery-container');
          galleryContainer.classList.remove('hidden');
          
          data.images.forEach(media => {
            addToGallery(media.url, media.fileType);
          });
        }
      })
      .catch(error => {
        console.error('Error loading gallery:', error);
      });
  }

  // Upload image or video to local server
  uploadBtn.addEventListener('click', () => {
    if (!capturedImage) return;

    showLoading(true);

    const isVideo = uploadBtn.dataset.mediaType === 'video';
    let formData = new FormData();
    
    if (isVideo) {
      formData.append('media', capturedImage, 'video.webm');
      formData.append('fileType', 'video');
    } else {
      const blob = dataURItoBlob(capturedImage);
      formData.append('media', blob, 'photo.jpg');
      formData.append('fileType', 'image');
    }
    
    formData.append('eventTag', document.body.className.replace('theme-', ''));

    fetch('/api/upload', {
      method: 'POST',
      body: formData,
    })
      .then((response) => response.json())
      .then((data) => {
        showLoading(false);

        if (data.success) {
          const fileType = data.media.fileType;
          
          if (fileType === 'video') {
            // Handle video in success modal
            uploadedImage.style.display = 'none';
            
            const videoElement = document.createElement('video');
            videoElement.src = data.media.url;
            videoElement.controls = true;
            videoElement.style.width = '100%';
            videoElement.id = 'uploaded-video';
            
            uploadedImageContainer.innerHTML = '';
            uploadedImageContainer.appendChild(videoElement);
          } else {
            // Handle image as before
            uploadedImage.style.display = 'block';
            uploadedImage.src = data.media.url;
            uploadedImageContainer.innerHTML = '';
          }
          
          imageUrlInput.value = window.location.origin + data.media.url;
          successModal.classList.remove('hidden');
          addToGallery(data.media.url, data.media.fileType);
          resetCamera();
        } else {
          showError(data.message || 'Failed to upload media');
        }
      })
      .catch((error) => {
        showLoading(false);
        showError('Network error, please try again');
        console.error('Upload error:', error);
      });
  });

  // Helper function to convert dataURI to blob
  function dataURItoBlob(dataURI) {
    const byteString = atob(dataURI.split(',')[1]);
    const mimeString = dataURI.split(',')[0].split(':')[1].split(';')[0];
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);

    for (let i = 0; i < byteString.length; i++) {
      ia[i] = byteString.charCodeAt(i);
    }

    return new Blob([ab], { type: mimeString });
  }

  // Hide loading screen after initialization
  setTimeout(() => {
    loadingScreen.style.opacity = '0';
    setTimeout(() => {
      loadingScreen.classList.add('hidden');
    }, 500);
  }, 2000);
  
  // Initialize camera
  captureBtn.addEventListener('click', () => {
    if (!cameraStream) {
      initCamera();
    } else {
      startCountdown();
    }
  });
  
  // Switch camera button event listener
  // Switch camera button event listener
  switchCameraBtn.addEventListener('click', () => {
    // If currently recording, stop recording first
    if (isRecording) {
      stopRecording();
    }
    
    if (cameraStream) {
      stopCameraStream();
      usingFrontCamera = !usingFrontCamera;
      initCamera().catch(error => {
        console.error('Error switching camera:', error);
      });
    }
  });
  
  // Function to stop camera stream
  function stopCameraStream() {
    if (cameraStream) {
      const tracks = cameraStream.getTracks();
      tracks.forEach(track => track.stop());
      cameraStream = null;
    }
  }
  
  // Function to initialize camera with specified constraints
  // Function to initialize camera with specified constraints
  function initCamera() {
    return new Promise((resolve, reject) => {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const constraints = { 
          video: { 
            facingMode: usingFrontCamera ? "user" : "environment",
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: true  // Add audio for video recording
        };
        
        navigator.mediaDevices.getUserMedia(constraints)
          .then(stream => {
            cameraStream = stream;
            
            const video = document.createElement('video');
            video.srcObject = stream;
            video.setAttribute('playsinline', true);
            video.setAttribute('autoplay', true);
            video.style.width = '100%';
            video.style.height = '100%';
            video.style.objectFit = 'cover';
            
            // Apply mirror effect only for preview with front camera
            video.style.transform = usingFrontCamera ? 'scaleX(-1)' : 'scaleX(1)';
            
            cameraFeed.innerHTML = '';
            cameraFeed.appendChild(video);
            video.play();
            
            captureBtn.textContent = 'Take Photo';
            switchCameraBtn.disabled = false;
            recordBtn.disabled = false;  // Enable record button
            switchCameraBtn.innerHTML = usingFrontCamera ? 
              '<span>Switch to Back Camera</span>' : 
              '<span>Switch to Front Camera</span>';
            
            previewContainer.style.transform = 'perspective(1000px) rotateX(2deg) rotateY(-2deg)';
            animatePreview();
            
            resolve(stream); // Resolve the promise with the stream
          })
          .catch(error => {
            console.error('Camera error:', error);
            if (error.name === 'NotAllowedError') {
              showError('Camera access denied. Please allow camera access.');
            } else if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
              usingFrontCamera = !usingFrontCamera;
              showError(`${usingFrontCamera ? "Back" : "Front"} camera not available, trying ${usingFrontCamera ? "front" : "back"} camera`);
              initCamera().then(resolve).catch(reject);
            } else {
              showError('Camera not available or error occurred');
            }
            reject(error);
          });
      } else {
        showError('Camera not supported in this browser');
        reject(new Error('Camera not supported'));
      }
    });
  }
  
  // Countdown and capture
  function startCountdown() {
    countdown.classList.remove('hidden');
    let count = 3;
    countdown.innerHTML = `<span>${count}</span>`;
    
    const countInterval = setInterval(() => {
      count--;
      
      if (count <= 0) {
        clearInterval(countInterval);
        countdown.classList.add('hidden');
        capturePhoto();
      } else {
        countdown.innerHTML = `<span>${count}</span>`;
      }
    }, 1000);
  }
  
  // Capture photo
  function capturePhoto() {
    flash.classList.remove('hidden');
    flash.style.opacity = '1';
    
    setTimeout(() => {
      flash.style.opacity = '0';
      setTimeout(() => {
        flash.classList.add('hidden');
      }, 300);
    }, 100);
    
    const video = cameraFeed.querySelector('video');
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    
    const ctx = canvas.getContext('2d');
    // Flip the image back if using front camera
    if (usingFrontCamera) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    capturedImage = canvas.toDataURL('image/jpeg');
    uploadBtn.dataset.mediaType = 'image';
    
    const img = document.createElement('img');
    img.src = capturedImage;
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'cover';
    
    cameraFeed.innerHTML = '';
    cameraFeed.appendChild(img);
    
    uploadBtn.disabled = false;
    retakeBtn.disabled = false;
    captureBtn.disabled = true;
    switchCameraBtn.disabled = true;
    recordBtn.disabled = true;
  }
  
  // Retake photo or video
  retakeBtn.addEventListener('click', () => {
    capturedImage = null;
    uploadBtn.dataset.mediaType = '';
    
    if (cameraStream) {
      const video = document.createElement('video');
      video.srcObject = cameraStream;
      video.setAttribute('playsinline', true);
      video.setAttribute('autoplay', true);
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.objectFit = 'cover';
      video.style.transform = usingFrontCamera ? 'scaleX(-1)' : 'scaleX(1)';
      
      cameraFeed.innerHTML = '';
      cameraFeed.appendChild(video);
      video.play();
      
      uploadBtn.disabled = true;
      retakeBtn.disabled = true;
      captureBtn.disabled = false;
      switchCameraBtn.disabled = false;
      recordBtn.disabled = false;
    } else {
      cameraFeed.innerHTML = '<div class="camera-placeholder"><span>Camera Preview</span></div>';
    }
  });
  
  // Close modal
  closeModalBtn.addEventListener('click', () => {
    successModal.classList.add('hidden');
  });
  
  // Add photo or video to gallery
  function addToGallery(mediaUrl, fileType = 'image') {
    const galleryContainer = document.querySelector('.gallery-container');
    galleryContainer.classList.remove('hidden');
    
    if (fileType === 'video' || mediaUrl.match(/\.(mp4|webm)$/i)) {
      const videoContainer = document.createElement('div');
      videoContainer.className = 'gallery-item video-item';
      
      const videoThumb = document.createElement('div');
      videoThumb.className = 'video-thumbnail';
      
      const playIcon = document.createElement('div');
      playIcon.className = 'play-icon';
      playIcon.innerHTML = '▶';
      
      const videoElement = document.createElement('video');
      videoElement.src = mediaUrl;
      videoElement.preload = 'metadata';
      
      videoThumb.appendChild(videoElement);
      videoThumb.appendChild(playIcon);
      videoContainer.appendChild(videoThumb);
      
      videoContainer.addEventListener('click', () => {
        const modalVideo = document.createElement('video');
        modalVideo.src = mediaUrl;
        modalVideo.controls = true;
        modalVideo.autoplay = true;
        modalVideo.style.width = '100%';
        modalVideo.id = 'uploaded-video';
        
        uploadedImageContainer.innerHTML = '';
        uploadedImageContainer.appendChild(modalVideo);
        
        uploadedImage.style.display = 'none';
        imageUrlInput.value = window.location.origin + mediaUrl;
        successModal.classList.remove('hidden');
      });
      
      gallery.prepend(videoContainer);
    } else {
      // Original image code
      const img = document.createElement('img');
      img.src = mediaUrl;
      img.alt = 'Gallery image';
      img.addEventListener('click', () => {
        uploadedImage.src = mediaUrl;
        uploadedImage.style.display = 'block';
        
        // Remove any video that might be in the container
        uploadedImageContainer.innerHTML = '';
        
        imageUrlInput.value = window.location.origin + mediaUrl;
        successModal.classList.remove('hidden');
      });
      
      gallery.prepend(img);
    }
  }
  
  // Reset camera for another photo or video
  function resetCamera() {
    capturedImage = null;
    uploadBtn.dataset.mediaType = 'image'; // Reset to default image mode
    
    if (cameraStream && cameraStream.active) {
      const video = document.createElement('video');
      video.srcObject = cameraStream;
      video.setAttribute('playsinline', true);
      video.setAttribute('autoplay', true);
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.objectFit = 'cover';
      video.style.transform = usingFrontCamera ? 'scaleX(-1)' : 'scaleX(1)';
      
      cameraFeed.innerHTML = '';
      cameraFeed.appendChild(video);
      video.play();
      
      switchCameraBtn.disabled = false;
      recordBtn.disabled = false;
    } else {
      cameraFeed.innerHTML = '<div class="camera-placeholder"><span>Camera Preview</span></div>';
    }
    
    uploadBtn.disabled = true;
    retakeBtn.disabled = true;
    captureBtn.disabled = false;
  }
  
  // Show error toast
  function showError(message) {
    const errorToast = document.getElementById('error-toast');
    errorToast.querySelector('p').textContent = message;
    errorToast.classList.remove('hidden');
    
    setTimeout(() => {
      errorToast.classList.add('hidden');
    }, 3000);
  }
  
  // Show/hide loading indicator
  function showLoading(show) {
    if (show) {
      loadingScreen.classList.remove('hidden');
      loadingScreen.style.opacity = '1';
    } else {
      loadingScreen.style.opacity = '0';
      setTimeout(() => {
        loadingScreen.classList.add('hidden');
      }, 500);
    }
  }
  
  // Animate preview with subtle movements
  function animatePreview() {
    const rotateX = Math.sin(Date.now() * 0.001) * 2;
    const rotateY = Math.cos(Date.now() * 0.001) * 2;
    
    previewContainer.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
    
    requestAnimationFrame(animatePreview);
  }
  
  // Initialize Three.js for background effects
  function initThreeJS() {
    const container = document.getElementById('three-container');
    
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      75, 
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    camera.position.z = 5;
    
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    container.appendChild(renderer.domElement);
    
    const primaryColor = document.body.classList.contains('theme-wedding') ? 
      0xf9a8d4 : document.body.classList.contains('theme-party') ? 
      0x3b82f6 : 0xf43f5e;
    
    const secondaryColor = document.body.classList.contains('theme-wedding') ? 
      0xc084fc : document.body.classList.contains('theme-party') ? 
      0x10b981 : 0x8b5cf6;
    
    const particlesCount = window.innerWidth < 768 ? 100 : 200;
    const particles = new THREE.Group();
    
    for (let i = 0; i < particlesCount; i++) {
      const geometry = new THREE.SphereGeometry(0.05, 8, 8);
      const material = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? primaryColor : secondaryColor,
        transparent: true,
        opacity: 0.7
      });
      
      const particle = new THREE.Mesh(geometry, material);
      
      particle.position.x = (Math.random() - 0.5) * 10;
      particle.position.y = (Math.random() - 0.5) * 10;
      particle.position.z = (Math.random() - 0.5) * 10;
      
      particle.userData = {
        speed: Math.random() * 0.01 + 0.003,
        direction: new THREE.Vector3(
          (Math.random() - 0.5) * 0.01,
          (Math.random() - 0.5) * 0.01,
          (Math.random() - 0.5) * 0.01
        )
      };
      
      particles.add(particle);
    }
    
    scene.add(particles);
    
    const framesCount = window.innerWidth < 768 ? 3 : 5;
    const frames = new THREE.Group();
    
    for (let i = 0; i < framesCount; i++) {
      const width = Math.random() * 2 + 1;
      const height = width * 0.75;
      const thickness = 0.05;
      
      const frameGeometry = new THREE.BoxGeometry(width, height, thickness);
      const frameMaterial = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? primaryColor : secondaryColor,
        transparent: true,
        opacity: 0.3,
        wireframe: true
      });
      
      const frame = new THREE.Mesh(frameGeometry, frameMaterial);
      
      frame.position.x = (Math.random() - 0.5) * 15;
      frame.position.y = (Math.random() - 0.5) * 15;
      frame.position.z = (Math.random() - 0.5) * 5 - 3;
      
      frame.rotation.x = Math.random() * Math.PI;
      frame.rotation.y = Math.random() * Math.PI;
      
      frame.userData = {
        rotationSpeed: {
          x: (Math.random() - 0.5) * 0.005,
          y: (Math.random() - 0.5) * 0.005,
          z: (Math.random() - 0.5) * 0.005
        }
      };
      
      frames.add(frame);
    }
    
    scene.add(frames);
    
    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
    
    function animate() {
      requestAnimationFrame(animate);
      
      particles.children.forEach(particle => {
        particle.position.x += particle.userData.direction.x;
        particle.position.y += particle.userData.direction.y;
        particle.position.z += particle.userData.direction.z;
        
        if (particle.position.x > 5) particle.position.x = -5;
        if (particle.position.x < -5) particle.position.x = 5;
        if (particle.position.y > 5) particle.position.y = -5;
        if (particle.position.y < -5) particle.position.y = 5;
        if (particle.position.z > 5) particle.position.z = -5;
        if (particle.position.z < -5) particle.position.z = 5;
      });
      
      frames.children.forEach(frame => {
        frame.rotation.x += frame.userData.rotationSpeed.x;
        frame.rotation.y += frame.userData.rotationSpeed.y;
        frame.rotation.z += frame.userData.rotationSpeed.z;
      });
      
      particles.rotation.y = mouse.x * 0.2;
      particles.rotation.x = mouse.y * 0.2;
      
      frames.rotation.y = mouse.x * 0.1;
      frames.rotation.x = mouse.y * 0.1;
      
      renderer.render(scene, camera);
    }
    
    const mouse = { x: 0, y: 0 };
    
    document.addEventListener('mousemove', (event) => {
      mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    });
    
    animate();
  }
  
  // Toggle recording
  function toggleRecording() {
    if (!cameraStream) {
      initCamera().then(() => {
        startRecording();
      });
    } else if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }

  // Start recording
  function startRecording() {
    if (!cameraStream) return;
    
    try {
      recordedChunks = [];
      const options = { mimeType: 'video/webm;codecs=vp9,opus' };
      mediaRecorder = new MediaRecorder(cameraStream, options);
      
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordedChunks.push(event.data);
        }
      };
      
      mediaRecorder.onstop = processVideo;
      
      captureBtn.disabled = true;
      switchCameraBtn.disabled = true;
      recordBtn.textContent = 'Stop Recording';
      recordBtn.classList.add('recording');
      
      // Show timer
      timerDisplay.classList.remove('hidden');
      recordingDuration = 0;
      updateTimerDisplay();
      
      recordingTimer = setInterval(() => {
        recordingDuration++;
        updateTimerDisplay();
        
        if (recordingDuration >= maxRecordingTime) {
          stopRecording();
        }
      }, 1000);
      
      mediaRecorder.start(100); // collect 100ms chunks
      isRecording = true;
      
    } catch (error) {
      console.error('Recording error:', error);
      showError('Recording not supported in this browser');
    }
  }

  // Update timer display
  function updateTimerDisplay() {
    const minutes = Math.floor(recordingDuration / 60).toString().padStart(2, '0');
    const seconds = (recordingDuration % 60).toString().padStart(2, '0');
    timerDisplay.textContent = `${minutes}:${seconds}`;
  }

  // Stop recording
  function stopRecording() {
    if (!mediaRecorder || mediaRecorder.state === 'inactive') return;
    
    mediaRecorder.stop();
    isRecording = false;
    
    clearInterval(recordingTimer);
    timerDisplay.classList.add('hidden');
    
    recordBtn.textContent = 'Record Video';
    recordBtn.classList.remove('recording');
  }

  // Process recorded video
  // Function to process the recorded video
  function processVideo() {
    const blob = new Blob(recordedChunks, { type: 'video/webm' });
    const videoURL = URL.createObjectURL(blob);
    
    // Display the recorded video
    const videoElement = document.createElement('video');
    videoElement.src = videoURL;
    videoElement.controls = true;
    videoElement.autoplay = false;
    videoElement.style.width = '100%';
    videoElement.style.height = '100%';
    videoElement.style.objectFit = 'cover';
    
    // Remove mirror effect in playback for front camera videos
    videoElement.style.transform = 'scaleX(1)'; // Always show non-mirrored in playback
    
    cameraFeed.innerHTML = '';
    cameraFeed.appendChild(videoElement);
    
    // Store the video for upload
    capturedImage = blob;
    uploadBtn.disabled = false;
    retakeBtn.disabled = false;
    
    // Update upload button to indicate it's a video
    uploadBtn.dataset.mediaType = 'video';
  }

  // Add event listener for the record button
  recordBtn.addEventListener('click', toggleRecording);
  
  // Share options
  document.querySelector('.share-btn').addEventListener('click', () => {
    const url = imageUrlInput.value;
    
    if (navigator.share) {
      navigator.share({
        title: 'My Photo Booth Image',
        text: 'Check out my photo from the interactive photo booth!',
        url: url
      })
      .catch(err => {
        console.error('Share failed:', err);
        copyToClipboard(url);
      });
    } else {
      copyToClipboard(url);
    }
  });
  
  // Copy URL to clipboard
  function copyToClipboard(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    
    showError('URL copied to clipboard!');
  }
  
  // Detect theme if not specified
  if (!document.body.className.includes('theme-')) {
    const hour = new Date().getHours();
    if (hour >= 17 || hour < 6) {
      document.body.classList.add('theme-party');
    } else {
      document.body.classList.add('theme-wedding');
    }
  }
});