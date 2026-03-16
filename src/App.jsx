import { 
  MessageCircle, Volume2, CheckCircle, XCircle, OctagonAlert, 
  Play, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Bell, 
  AlertTriangle, Phone, HandMetal, Eye, Ear, Camera, 
  CameraOff, SwitchCamera, Scan, BookOpen, Navigation,
  Mic, MicOff, Download, Trash2, History, X, Circle,
  FileText, Volume, Sparkles, Zap, Radio, Pause, StopCircle
} from 'lucide-react'
import { useState, useRef, useEffect } from 'react'
import { describeScene, readText, assessNavigation, askFollowUp } from './services/gemini'
import { compressImage } from './utils/imageCompression'
import soundClassifier from './services/soundClassifier'

function App() {
  const [mode, setMode] = useState('visual')
  const [visualMode, setVisualMode] = useState('scene')
  const [response, setResponse] = useState('')
  const [loading, setLoading] = useState(false)
  const [cameraActive, setCameraActive] = useState(false)
  const [facingMode, setFacingMode] = useState('user')
  const [continuousMode, setContinuousMode] = useState(false)
  const [followUpMode, setFollowUpMode] = useState(false)
  const [followUpQuestion, setFollowUpQuestion] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [lastImageData, setLastImageData] = useState(null)
  const [conversationHistory, setConversationHistory] = useState([])
  const [showHistoryModal, setShowHistoryModal] = useState(false)
  const [micPermissionGranted, setMicPermissionGranted] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  
  // Hearing mode states - Live Captions
  const [captioningActive, setCaptioningActive] = useState(false)
  const [captions, setCaptions] = useState([])
  const [currentCaption, setCurrentCaption] = useState('')
  
  // Hearing mode states - Sound Detection
  const [soundDetectionActive, setSoundDetectionActive] = useState(false)
  const [soundEvents, setSoundEvents] = useState([])
  const [flashAlert, setFlashAlert] = useState(false)
  const [hearingMode, setHearingMode] = useState('captions')
  const [currentVolume, setCurrentVolume] = useState(0)
  const [aiClassifierReady, setAiClassifierReady] = useState(false)
  
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const intervalRef = useRef(null)
  const recognitionRef = useRef(null)
  const captionRecognitionRef = useRef(null)
  const speechQueueRef = useRef([])
  const isSpeakingRef = useRef(false)
  const lastImageDataRef = useRef(null)
  const conversationHistoryRef = useRef([])
  const shouldStopSpeechRef = useRef(false)
  const captionsEndRef = useRef(null)
  const soundsEndRef = useRef(null)

  useEffect(() => {
    if (captionsEndRef.current) {
      captionsEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [captions, currentCaption])

  useEffect(() => {
    if (soundsEndRef.current) {
      soundsEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [soundEvents])

  useEffect(() => {
    lastImageDataRef.current = lastImageData
    conversationHistoryRef.current = conversationHistory
  }, [lastImageData, conversationHistory])

  useEffect(() => {
    const saved = localStorage.getItem('navya_conversation')
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        setConversationHistory(parsed)
      } catch (e) {
        console.error('Failed to load conversation history')
      }
    }
  }, [])

  useEffect(() => {
    if (conversationHistory.length > 0) {
      localStorage.setItem('navya_conversation', JSON.stringify(conversationHistory))
    }
  }, [conversationHistory])

  useEffect(() => {
    const initClassifier = async () => {
      const ready = await soundClassifier.initialize()
      setAiClassifierReady(ready)
      if (ready) {
        console.log('AI Sound Classifier initialized')
      }
    }
    initClassifier()

    return () => {
      soundClassifier.stop()
    }
  }, [])

  const stopEverything = () => {
    console.log('STOP - Stopping all activity')
    shouldStopSpeechRef.current = true
    speechSynthesis.cancel()
    speechQueueRef.current = []
    setLoading(false)
    setFollowUpMode(false)
    setIsListening(false)
    setIsSpeaking(false)
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch (e) {
        console.log('Recognition already stopped')
      }
    }
  }

  const addToConversation = (role, content) => {
    setConversationHistory(prev => [...prev, { role, content, timestamp: Date.now() }])
  }

  const clearConversation = () => {
    setConversationHistory([])
    localStorage.removeItem('navya_conversation')
    speakWithQueue("Conversation memory cleared.")
  }

  const addCaption = (text, isFinal) => {
    const timestamp = new Date().toLocaleTimeString()
    
    if (isFinal) {
      setCaptions(prev => [...prev, { text, timestamp, id: Date.now() }])
      setCurrentCaption('')
    } else {
      setCurrentCaption(text)
    }
  }

  const clearCaptions = () => {
    setCaptions([])
    setCurrentCaption('')
  }

  const exportTranscript = () => {
    const transcript = captions.map(c => `[${c.timestamp}] ${c.text}`).join('\n')
    const blob = new Blob([transcript], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `transcript-${Date.now()}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const addSoundEvent = (classification) => {
    const timestamp = new Date().toLocaleTimeString()
    const event = {
      id: Date.now(),
      soundType: classification.type,
      urgency: classification.urgency,
      description: classification.description,
      volume: classification.volume,
      confidence: classification.confidence,
      icon: classification.icon,
      timestamp
    }
    
    setSoundEvents(prev => [event, ...prev])
    triggerFlashAlert(classification.urgency)
    triggerHapticFeedback(classification.urgency)
    
    setCurrentVolume(classification.volume)
  }

  const triggerFlashAlert = (urgency) => {
    setFlashAlert(urgency)
    setTimeout(() => setFlashAlert(false), urgency === 'urgent' ? 1000 : 500)
  }

  const triggerHapticFeedback = (urgency) => {
    if ('vibrate' in navigator) {
      if (urgency === 'urgent') {
        navigator.vibrate([200, 100, 200, 100, 200])
      } else if (urgency === 'attention') {
        navigator.vibrate([100, 50, 100])
      } else {
        navigator.vibrate(50)
      }
    }
  }

  const clearSoundEvents = () => {
    setSoundEvents([])
  }

  const exportSoundLog = () => {
    const log = soundEvents.map(e => 
      `[${e.timestamp}] ${e.soundType.toUpperCase()} (${e.urgency}) - ${e.description} - Volume: ${e.volume}% - Confidence: ${e.confidence}%`
    ).join('\n')
    const blob = new Blob([log], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sound-log-${Date.now()}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const startSoundDetection = async () => {
    console.log('Starting AI sound detection')
    
    if (!micPermissionGranted) {
      const granted = await requestMicrophonePermission()
      if (!granted) {
        alert('Microphone permission is required for sound detection.')
        return
      }
    }

    if (!aiClassifierReady) {
      alert('AI Sound Classifier is still initializing. Please wait a moment and try again.')
      return
    }

    try {
      const started = await soundClassifier.startListening((classification) => {
        console.log('Sound classified:', classification)
        addSoundEvent(classification)
      })

      if (started) {
        setSoundDetectionActive(true)
        console.log('AI Sound detection active')
      }
    } catch (error) {
      console.error('Sound detection error:', error)
      alert('Could not start sound detection. Error: ' + error.message)
    }
  }

  const stopSoundDetection = () => {
    soundClassifier.stop()
    setSoundDetectionActive(false)
    setCurrentVolume(0)
    console.log('Sound detection stopped')
  }

  const getUrgencyColor = (urgency) => {
    switch (urgency) {
      case 'urgent': return 'border-red-500 bg-red-500/20'
      case 'attention': return 'border-yellow-500 bg-yellow-500/20'
      case 'info': return 'border-blue-500 bg-blue-500/20'
      default: return 'border-white/20'
    }
  }

  const renderSoundIcon = (iconName) => {
    const iconMap = {
      MessageCircle,
      Volume2,
      CheckCircle,
      XCircle,
      OctagonAlert,
      Play,
      ArrowUp,
      ArrowDown,
      ArrowLeft,
      ArrowRight,
      Bell,
      AlertTriangle,
      Phone,
      HandMetal
    }

    const IconComponent = iconMap[iconName] || Volume2
    return <IconComponent className="w-8 h-8" strokeWidth={2} />
  }

  const stripMarkdown = (text) => {
    return text
      .replace(/\*\*\*(.+?)\*\*\*/g, '$1')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/\*(.+?)\*/g, '$1')
      .replace(/\*/g, '')
      .replace(/#{1,6}\s+/g, '')
      .replace(/`{1,3}(.+?)`{1,3}/g, '$1')
      .replace(/\[(.+?)\]\(.+?\)/g, '$1')
      .replace(/^[-*+]\s+/gm, '')
      .replace(/^\d+\.\s+/gm, '')
      .replace(/_{2,}/g, '')
      .replace(/~{2}(.+?)~{2}/g, '$1')
  }

  const isStopCommand = (text) => {
    const stopWords = ['done', 'stop', 'exit', 'no more questions', 'finish', 'end', 'quit', 'cancel', "that's all", 'nothing else', 'pause', 'be quiet', 'shut up', 'silence']
    const lowerText = text.toLowerCase().trim()
    return stopWords.some(word => lowerText.includes(word))
  }

  const requestMicrophonePermission = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach(track => track.stop())
      setMicPermissionGranted(true)
      return true
    } catch (error) {
      console.error('Microphone permission denied:', error)
      setMicPermissionGranted(false)
      return false
    }
  }

  const startCaptioning = async () => {
    if (!micPermissionGranted) {
      const granted = await requestMicrophonePermission()
      if (!granted) {
        alert('Microphone permission is required for live captions.')
        return
      }
    }

    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
      captionRecognitionRef.current = new SpeechRecognition()
      captionRecognitionRef.current.continuous = true
      captionRecognitionRef.current.interimResults = true
      captionRecognitionRef.current.lang = 'en-US'
      
      captionRecognitionRef.current.onresult = (event) => {
        const result = event.results[event.results.length - 1]
        const transcript = result[0].transcript
        addCaption(transcript, result.isFinal)
      }
      
      captionRecognitionRef.current.onerror = (event) => {
        console.error('Caption recognition error:', event.error)
        if (event.error === 'no-speech') return
        if (event.error === 'not-allowed') {
          alert('Microphone access denied.')
          stopCaptioning()
        }
      }
      
      captionRecognitionRef.current.onend = () => {
        if (captioningActive) {
          try {
            captionRecognitionRef.current.start()
          } catch (e) {
            console.error('Could not restart captioning:', e)
          }
        }
      }
      
      try {
        captionRecognitionRef.current.start()
        setCaptioningActive(true)
      } catch (error) {
        console.error('Could not start captioning:', error)
        alert('Could not start live captions.')
      }
    } else {
      alert('Speech recognition not supported. Please use Chrome or Edge.')
    }
  }

  const stopCaptioning = () => {
    if (captionRecognitionRef.current) {
      captionRecognitionRef.current.stop()
      setCaptioningActive(false)
    }
  }

  const submitFollowUp = async (question) => {
    if (!question.trim() || !lastImageDataRef.current || loading) return
    
    if (isStopCommand(question)) {
      stopEverything()
      speakWithQueue("Okay, I've stopped. Start a new analysis when you're ready.")
      return
    }
    
    setLoading(true)
    setResponse(`Analyzing: "${question}"...`)
    setFollowUpQuestion('')
    
    addToConversation('user', question)
    
    try {
      const result = await askFollowUp(
        lastImageDataRef.current, 
        question, 
        conversationHistoryRef.current
      )
      setResponse(result)
      addToConversation('assistant', result)
      
      shouldStopSpeechRef.current = false
      speakWithQueue(stripMarkdown(result), () => {
        if (!shouldStopSpeechRef.current) {
          speakWithQueue("Ask another question, or say 'stop' to finish.", () => {
            setTimeout(() => {
              if (!shouldStopSpeechRef.current) {
                startAutoListening()
              }
            }, 500)
          })
        }
      })
      
    } catch (error) {
      const errorMsg = `Error: ${error.message}`
      setResponse(errorMsg)
      speakWithQueue(errorMsg)
      setFollowUpMode(false)
    }
    
    setLoading(false)
  }

  useEffect(() => {
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
      recognitionRef.current = new SpeechRecognition()
      recognitionRef.current.continuous = true
      recognitionRef.current.interimResults = true
      recognitionRef.current.lang = 'en-US'
      recognitionRef.current.maxAlternatives = 1
      
      recognitionRef.current.onresult = (event) => {
        const result = event.results[event.results.length - 1]
        const transcript = result[0].transcript.trim()
        
        if (isStopCommand(transcript)) {
          console.log('STOP command detected:', transcript)
          setFollowUpQuestion(transcript)
          stopEverything()
          speakWithQueue("Stopping.")
          return
        }
        
        if (result.isFinal && followUpMode) {
          setFollowUpQuestion(transcript)
          setIsListening(false)
          if (recognitionRef.current) {
            recognitionRef.current.stop()
          }
          setTimeout(() => submitFollowUp(transcript), 100)
        }
      }
      
      recognitionRef.current.onerror = (event) => {
        console.error('Speech recognition error:', event.error)
        setIsListening(false)
        
        if (event.error === 'no-speech') {
          // Don't stop follow-up mode on no-speech
        } else if (event.error === 'network') {
          speakWithQueue("Network error.")
          setFollowUpMode(false)
        } else if (event.error === 'not-allowed' || event.error === 'permission-denied') {
          speakWithQueue("Microphone access denied.")
          setFollowUpMode(false)
        }
      }
      
      recognitionRef.current.onend = () => {
        setIsListening(false)
      }
    }
  }, [followUpMode])

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: facingMode },
        audio: false
      })
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        setCameraActive(true)
      }
      
      if (!micPermissionGranted) {
        await requestMicrophonePermission()
      }
    } catch (error) {
      setResponse(`Camera error: ${error.message}`)
      speakWithQueue(`Camera error.`)
    }
  }

  const switchCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const tracks = videoRef.current.srcObject.getTracks()
      tracks.forEach(track => track.stop())
    }
    
    setFacingMode(prev => prev === 'user' ? 'environment' : 'user')
    
    setTimeout(() => startCamera(), 100)
  }

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const tracks = videoRef.current.srcObject.getTracks()
      tracks.forEach(track => track.stop())
      setCameraActive(false)
      setContinuousMode(false)
      stopEverything()
    }
  }

  const captureFrame = async () => {
    const canvas = canvasRef.current
    const video = videoRef.current
    
    if (!video || !canvas) return null
    
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    
    const ctx = canvas.getContext('2d')
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, 0, 0)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    
    const base64 = canvas.toDataURL('image/jpeg', 0.8).split(',')[1]
    const compressed = await compressImage(base64, 800, 0.7)
    return compressed
  }

  const speakWithQueue = (text, onComplete) => {
    if (!('speechSynthesis' in window)) {
      if (onComplete) onComplete()
      return
    }

    speechQueueRef.current.push({ text, onComplete })
    
    if (!isSpeakingRef.current) {
      processNextSpeech()
    }
  }

  const processNextSpeech = () => {
    if (shouldStopSpeechRef.current || speechQueueRef.current.length === 0) {
      isSpeakingRef.current = false
      setIsSpeaking(false)
      shouldStopSpeechRef.current = false
      return
    }

    isSpeakingRef.current = true
    setIsSpeaking(true)
    const { text, onComplete } = speechQueueRef.current.shift()

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.rate = 0.9

    utterance.onend = () => {
      if (onComplete && !shouldStopSpeechRef.current) onComplete()
      processNextSpeech()
    }

    utterance.onerror = () => {
      if (onComplete) onComplete()
      processNextSpeech()
    }

    speechSynthesis.speak(utterance)
  }

  const startAutoListening = async () => {
    if (!micPermissionGranted) {
      const granted = await requestMicrophonePermission()
      if (!granted) {
        speakWithQueue("Microphone permission needed.")
        setFollowUpMode(false)
        return
      }
    }

    if (recognitionRef.current && !isListening && !loading) {
      setIsListening(true)
      try {
        setTimeout(() => {
          try {
            recognitionRef.current.start()
          } catch (error) {
            setIsListening(false)
            speakWithQueue("Voice recognition not available.")
            setFollowUpMode(false)
          }
        }, 500)
      } catch (error) {
        setIsListening(false)
        speakWithQueue("Voice recognition not available.")
        setFollowUpMode(false)
      }
    }
  }

  const analyzeScene = async () => {
    if (loading) return
    
    setLoading(true)
    setResponse('Analyzing scene...')
    
    // Start listening for "stop" command immediately
    if (micPermissionGranted) {
      startAutoListening()
    }
    
    try {
      const imageData = await captureFrame()
      if (!imageData) {
        setResponse('Could not capture image')
        setLoading(false)
        return
      }
      
      setLastImageData(imageData)
      const result = await describeScene(imageData, conversationHistoryRef.current)
      setResponse(result)
      setFollowUpMode(true)
      
      addToConversation('user', 'Describe the scene')
      addToConversation('assistant', result)
      
      shouldStopSpeechRef.current = false
      speakWithQueue(stripMarkdown(result), () => {
        if (!shouldStopSpeechRef.current) {
          speakWithQueue("Ask another question, or say 'stop' to finish.", () => {
            setTimeout(() => {
              if (!shouldStopSpeechRef.current && !isListening) {
                startAutoListening()
              }
            }, 500)
          })
        }
      })
      
    } catch (error) {
      const errorMsg = `Error: ${error.message}`
      setResponse(errorMsg)
      speakWithQueue(errorMsg)
    }
    
    setLoading(false)
  }

  const analyzeText = async () => {
    if (loading) return
    
    setLoading(true)
    setResponse('Reading text...')
    
    // Start listening for "stop" command immediately
    if (micPermissionGranted) {
      startAutoListening()
    }
    
    try {
      const imageData = await captureFrame()
      if (!imageData) {
        setResponse('Could not capture image')
        setLoading(false)
        return
      }
      
      setLastImageData(imageData)
      const result = await readText(imageData, conversationHistoryRef.current)
      setResponse(result)
      setFollowUpMode(true)
      
      addToConversation('user', 'Read the text')
      addToConversation('assistant', result)
      
      shouldStopSpeechRef.current = false
      speakWithQueue(stripMarkdown(result), () => {
        if (!shouldStopSpeechRef.current) {
          speakWithQueue("Ask another question, or say 'stop' to finish.", () => {
            setTimeout(() => {
              if (!shouldStopSpeechRef.current && !isListening) {
                startAutoListening()
              }
            }, 500)
          })
        }
      })
      
    } catch (error) {
      const errorMsg = `Error: ${error.message}`
      setResponse(errorMsg)
      speakWithQueue(errorMsg)
    }
    
    setLoading(false)
  }

  const analyzeNavigation = async () => {
    if (loading) return
    
    setLoading(true)
    setResponse('Checking navigation...')
    
    // Start listening for "stop" command immediately
    if (micPermissionGranted) {
      startAutoListening()
    }
    
    try {
      const imageData = await captureFrame()
      if (!imageData) {
        setResponse('Could not capture image')
        setLoading(false)
        return
      }
      
      setLastImageData(imageData)
      const result = await assessNavigation(imageData, conversationHistoryRef.current)
      setResponse(result)
      setFollowUpMode(true)
      
      addToConversation('user', 'Is it safe to proceed?')
      addToConversation('assistant', result)
      
      shouldStopSpeechRef.current = false
      speakWithQueue(stripMarkdown(result), () => {
        if (!shouldStopSpeechRef.current) {
          speakWithQueue("Ask another question, or say 'stop' to finish.", () => {
            setTimeout(() => {
              if (!shouldStopSpeechRef.current && !isListening) {
                startAutoListening()
              }
            }, 500)
          })
        }
      })
      
    } catch (error) {
      const errorMsg = `Error: ${error.message}`
      setResponse(errorMsg)
      speakWithQueue(errorMsg)
    }
    
    setLoading(false)
  }

  const handleManualFollowUp = () => {
    submitFollowUp(followUpQuestion)
  }

  useEffect(() => {
    if (continuousMode && cameraActive) {
      intervalRef.current = setInterval(() => {
        analyzeScene()
      }, 10000)
      analyzeScene()
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
    
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
    }
  }, [continuousMode, cameraActive])

  useEffect(() => {
    return () => {
      if (captionRecognitionRef.current) {
        captionRecognitionRef.current.stop()
      }
      if (recognitionRef.current) {
        recognitionRef.current.stop()
      }
      stopSoundDetection()
    }
  }, [])

  return (
    <div className="min-h-screen bg-black text-white relative">
      {flashAlert && (
        <div className={`fixed inset-0 z-50 pointer-events-none ${
          flashAlert === 'urgent' ? 'bg-red-500' : 
          flashAlert === 'attention' ? 'bg-yellow-500' : 
          'bg-blue-500'
        } opacity-50 animate-pulse`} />
      )}
      
      <div className="glass-header p-4 md:p-6 border-b border-white/10">
        <h1 className="text-3xl md:text-4xl font-bold text-center bg-gradient-to-r from-white to-gray-400 bg-clip-text text-transparent">
          Navya
        </h1>
        <p className="text-center text-xs md:text-sm text-gray-400 mt-1">Your guide through unfamiliar spaces</p>
      </div>

      <div className="flex gap-3 p-4 md:p-6">
        <button
          onClick={() => setMode('visual')}
          className={`flex-1 py-3 md:py-4 rounded-xl font-semibold text-sm md:text-base transition-all flex items-center justify-center gap-2 ${
            mode === 'visual' 
              ? 'glass-active border border-white/30' 
              : 'glass border border-white/10 hover:border-white/20'
          }`}
        >
          <Eye className="w-5 h-5" />
          <span>Visual</span>
        </button>
        <button
          onClick={() => setMode('hearing')}
          className={`flex-1 py-3 md:py-4 rounded-xl font-semibold text-sm md:text-base transition-all flex items-center justify-center gap-2 ${
            mode === 'hearing' 
              ? 'glass-active border border-white/30' 
              : 'glass border border-white/10 hover:border-white/20'
          }`}
        >
          <Ear className="w-5 h-5" />
          <span>Hearing</span>
        </button>
      </div>

      {mode === 'visual' && (
        <div className="p-4 md:p-6">
          <div className="mb-6 relative bg-black rounded-2xl overflow-hidden aspect-video max-h-[400px] border border-white/10">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
              style={{ transform: facingMode === 'user' ? 'scaleX(-1)' : 'none' }}
            />
            {!cameraActive && (
              <div className="absolute inset-0 flex items-center justify-center glass">
                <div className="text-center">
                  <CameraOff className="w-12 h-12 mx-auto mb-2 opacity-50" />
                  <p className="text-gray-400 text-sm md:text-base">Camera not active</p>
                </div>
              </div>
            )}
            
            {cameraActive && (
              <button
                onClick={switchCamera}
                className="absolute top-4 right-4 glass p-3 rounded-full border border-white/30 hover:border-white/50 hover:scale-110 transition-all"
                aria-label="Switch camera"
              >
                <SwitchCamera className="w-5 h-5" />
              </button>
            )}
            
            {continuousMode && (
              <div className="absolute top-4 left-4 glass-badge px-3 py-1.5 rounded-full text-xs md:text-sm font-bold flex items-center gap-2 border border-red-500/50">
                <Circle className="w-2 h-2 fill-red-500 text-red-500 animate-pulse" />
                <span>LIVE</span>
              </div>
            )}
            
            {isListening && (
              <div className="absolute bottom-4 left-4 glass-badge px-3 py-1.5 rounded-full text-xs md:text-sm font-bold flex items-center gap-2 border border-white/50 animate-pulse">
                <Mic className="w-4 h-4" />
                <span>Listening...</span>
              </div>
            )}
          </div>
          
          {conversationHistory.length > 0 && (
            <button
              onClick={() => setShowHistoryModal(true)}
              className="mb-4 glass px-4 py-2 rounded-xl text-sm font-semibold border border-white/20 hover:border-white/40 transition-all flex items-center gap-2"
            >
              <History className="w-4 h-4" />
              <span>{conversationHistory.length} messages · View History</span>
            </button>
          )}
          
          <canvas ref={canvasRef} className="hidden" />

          {!cameraActive ? (
            <button
              onClick={startCamera}
              className="w-full glass-button py-4 md:py-5 rounded-xl font-semibold text-base md:text-lg mb-4 border border-white/20 hover:border-white/40 transition-all flex items-center justify-center gap-2"
            >
              <Camera className="w-5 h-5" />
              <span>Start Camera</span>
            </button>
          ) : (
            <>
              {/* STOP BUTTON - Shows when speaking or loading */}
              {(loading || isSpeaking) && (
                <button
                  onClick={stopEverything}
                  className="w-full mb-4 glass-button py-4 rounded-xl font-semibold text-base border border-red-500/50 hover:border-red-500/70 transition-all flex items-center justify-center gap-2 animate-pulse"
                >
                  <StopCircle className="w-5 h-5" />
                  <span>Stop Navya (or say "stop")</span>
                </button>
              )}

              <div className="grid grid-cols-3 gap-3 mb-4">
                <button
                  onClick={() => {
                    setVisualMode('scene')
                    setContinuousMode(false)
                    setFollowUpMode(false)
                  }}
                  className={`py-3 md:py-4 rounded-xl text-xs md:text-sm font-semibold transition-all flex flex-col items-center justify-center gap-1 ${
                    visualMode === 'scene' ? 'glass-active border border-white/30' : 'glass border border-white/10 hover:border-white/20'
                  }`}
                >
                  <Scan className="w-5 h-5" />
                  <span>Scene</span>
                </button>
                <button
                  onClick={() => {
                    setVisualMode('text')
                    setContinuousMode(false)
                    setFollowUpMode(false)
                  }}
                  className={`py-3 md:py-4 rounded-xl text-xs md:text-sm font-semibold transition-all flex flex-col items-center justify-center gap-1 ${
                    visualMode === 'text' ? 'glass-active border border-white/30' : 'glass border border-white/10 hover:border-white/20'
                  }`}
                >
                  <BookOpen className="w-5 h-5" />
                  <span>Text</span>
                </button>
                <button
                  onClick={() => {
                    setVisualMode('navigation')
                    setContinuousMode(false)
                    setFollowUpMode(false)
                  }}
                  className={`py-3 md:py-4 rounded-xl text-xs md:text-sm font-semibold transition-all flex flex-col items-center justify-center gap-1 ${
                    visualMode === 'navigation' ? 'glass-active border border-white/30' : 'glass border border-white/10 hover:border-white/20'
                  }`}
                >
                  <Navigation className="w-5 h-5" />
                  <span>Nav</span>
                </button>
              </div>

              <div className="space-y-3 mb-4">
                {visualMode === 'scene' && (
                  <>
                    <button
                      onClick={analyzeScene}
                      disabled={loading || continuousMode}
                      className="w-full glass-button py-4 md:py-5 rounded-xl font-semibold text-base md:text-lg disabled:opacity-50 border border-white/20 hover:border-white/40 transition-all flex items-center justify-center gap-2"
                    >
                      {loading ? (
                        <>
                          <Zap className="w-5 h-5 animate-pulse" />
                          <span>Analyzing...</span>
                        </>
                      ) : (
                        <>
                          <Scan className="w-5 h-5" />
                          <span>Describe Scene</span>
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => setContinuousMode(!continuousMode)}
                      disabled={loading}
                      className={`w-full glass-button py-3 md:py-4 rounded-xl font-semibold text-sm md:text-base border transition-all flex items-center justify-center gap-2 ${
                        continuousMode 
                          ? 'border-red-500/50 hover:border-red-500/70' 
                          : 'border-white/20 hover:border-white/40'
                      } disabled:opacity-50`}
                    >
                      {continuousMode ? (
                        <>
                          <Pause className="w-4 h-4" />
                          <span>Stop Continuous</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          <span>Continuous (10s)</span>
                        </>
                      )}
                    </button>
                  </>
                )}

                {visualMode === 'text' && (
                  <button
                    onClick={analyzeText}
                    disabled={loading}
                    className="w-full glass-button py-4 md:py-5 rounded-xl font-semibold text-base md:text-lg disabled:opacity-50 border border-white/20 hover:border-white/40 transition-all flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <Zap className="w-5 h-5 animate-pulse" />
                        <span>Reading...</span>
                      </>
                    ) : (
                      <>
                        <BookOpen className="w-5 h-5" />
                        <span>Read Text</span>
                      </>
                    )}
                  </button>
                )}

                {visualMode === 'navigation' && (
                  <button
                    onClick={analyzeNavigation}
                    disabled={loading}
                    className="w-full glass-button py-4 md:py-5 rounded-xl font-semibold text-base md:text-lg disabled:opacity-50 border border-white/20 hover:border-white/40 transition-all flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <Zap className="w-5 h-5 animate-pulse" />
                        <span>Checking...</span>
                      </>
                    ) : (
                      <>
                        <Navigation className="w-5 h-5" />
                        <span>Is It Safe?</span>
                      </>
                    )}
                  </button>
                )}

                {conversationHistory.length > 0 && (
                  <button
                    onClick={clearConversation}
                    className="w-full glass py-2 md:py-3 rounded-xl font-semibold text-sm border border-white/10 hover:border-white/20 transition-all flex items-center justify-center gap-2"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Clear Memory</span>
                  </button>
                )}

                <button
                  onClick={stopCamera}
                  className="w-full glass-button py-3 md:py-4 rounded-xl font-semibold text-sm md:text-base border border-red-500/30 hover:border-red-500/50 transition-all flex items-center justify-center gap-2"
                >
                  <CameraOff className="w-4 h-4" />
                  <span>Stop Camera</span>
                </button>
              </div>

              {followUpMode && !continuousMode && (
                <div className="mb-4 glass p-4 rounded-xl border border-white/20">
                  <div className="flex items-center gap-2 mb-2">
                    <Mic className="w-4 h-4" />
                    <p className="text-xs md:text-sm font-semibold">Voice Control Active</p>
                  </div>
                  <p className="text-xs md:text-sm text-gray-400 mb-3">
                    <strong>Ask:</strong> Just speak!<br/>
                    <strong>Stop:</strong> Say "stop" anytime
                  </p>
                  
                  {followUpQuestion && (
                    <div className="mb-3 p-2 glass rounded-lg text-xs border border-white/10">
                      <strong>Captured:</strong> "{followUpQuestion}"
                    </div>
                  )}
                  
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={followUpQuestion}
                      onChange={(e) => setFollowUpQuestion(e.target.value)}
                      onKeyPress={(e) => e.key === 'Enter' && handleManualFollowUp()}
                      placeholder="Or type your question..."
                      className="flex-1 px-3 py-2 glass rounded-lg text-sm border border-white/10 focus:border-white/30 outline-none"
                      disabled={loading}
                    />
                    <button
                      onClick={handleManualFollowUp}
                      disabled={loading || !followUpQuestion.trim()}
                      className="glass-button px-4 py-2 rounded-lg font-semibold text-sm disabled:opacity-50 border border-white/20 hover:border-white/40 transition-all"
                    >
                      Ask
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {response && (
            <div className="glass p-4 rounded-xl border border-white/10">
              <div className="flex items-center gap-2 mb-2">
                <Sparkles className="w-4 h-4" />
                <h3 className="font-bold text-sm md:text-base">Navya's Response:</h3>
              </div>
              <p className="text-xs md:text-sm leading-relaxed whitespace-pre-wrap text-gray-300">{response}</p>
            </div>
          )}
        </div>
      )}

      {mode === 'hearing' && (
        <div className="p-4 md:p-6">
          <div className="flex gap-3 mb-6">
            <button
              onClick={() => setHearingMode('captions')}
              className={`flex-1 py-3 rounded-xl font-semibold text-sm transition-all flex items-center justify-center gap-2 ${
                hearingMode === 'captions'
                  ? 'glass-active border border-white/30'
                  : 'glass border border-white/10 hover:border-white/20'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Live Captions</span>
            </button>
            <button
              onClick={() => setHearingMode('sounds')}
              className={`flex-1 py-3 rounded-xl font-semibold text-sm transition-all flex items-center justify-center gap-2 ${
                hearingMode === 'sounds'
                  ? 'glass-active border border-white/30'
                  : 'glass border border-white/10 hover:border-white/20'
              }`}
            >
              <Radio className="w-4 h-4" />
              <span>Sound Detection</span>
            </button>
          </div>

          {hearingMode === 'captions' && (
            <>
              <div className="mb-6 glass rounded-2xl border border-white/10 p-6 min-h-[400px] max-h-[500px] overflow-y-auto">
                <div className="flex items-center gap-2 mb-4">
                  {captioningActive && <Circle className="w-3 h-3 fill-red-500 text-red-500 animate-pulse" />}
                  <h2 className="text-xl md:text-2xl font-bold">Live Captions</h2>
                </div>
                
                {captions.length === 0 && !currentCaption && !captioningActive && (
                  <div className="text-center py-12 text-gray-400">
                    <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p className="text-lg mb-2">No captions yet</p>
                    <p className="text-sm">Start live captioning to see real-time speech-to-text</p>
                  </div>
                )}
                
                <div className="space-y-3">
                  {captions.map((caption) => (
                    <div key={caption.id} className="glass-active p-3 rounded-lg border border-white/10">
                      <div className="text-xs text-gray-400 mb-1">{caption.timestamp}</div>
                      <p className="text-base md:text-lg leading-relaxed">{caption.text}</p>
                    </div>
                  ))}
                  
                  {currentCaption && (
                    <div className="glass p-3 rounded-lg border border-white/30 animate-pulse">
                      <div className="text-xs text-gray-400 mb-1">Now</div>
                      <p className="text-base md:text-lg leading-relaxed text-gray-300">{currentCaption}</p>
                    </div>
                  )}
                  
                  <div ref={captionsEndRef} />
                </div>
              </div>

              <div className="space-y-3">
                {!captioningActive ? (
                  <button
                    onClick={startCaptioning}
                    className="w-full glass-button py-4 md:py-5 rounded-xl font-semibold text-base md:text-lg border border-white/20 hover:border-white/40 transition-all flex items-center justify-center gap-2"
                  >
                    <Mic className="w-5 h-5" />
                    <span>Start Live Captions</span>
                  </button>
                ) : (
                  <button
                    onClick={stopCaptioning}
                    className="w-full glass-button py-4 md:py-5 rounded-xl font-semibold text-base md:text-lg border border-red-500/50 hover:border-red-500/70 transition-all flex items-center justify-center gap-2"
                  >
                    <MicOff className="w-5 h-5" />
                    <span>Stop Captions</span>
                  </button>
                )}

                {captions.length > 0 && (
                  <>
                    <button
                      onClick={exportTranscript}
                      className="w-full glass py-3 md:py-4 rounded-xl font-semibold text-sm md:text-base border border-white/20 hover:border-white/40 transition-all flex items-center justify-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      <span>Export Transcript ({captions.length} captions)</span>
                    </button>
                    
                    <button
                      onClick={clearCaptions}
                      className="w-full glass py-2 md:py-3 rounded-xl font-semibold text-sm border border-white/10 hover:border-white/20 transition-all flex items-center justify-center gap-2"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Clear Captions</span>
                    </button>
                  </>
                )}
              </div>

              <div className="mt-6 glass p-4 rounded-xl border border-white/10">
                <h3 className="font-bold mb-2 text-sm">How it works:</h3>
                <ul className="text-xs text-gray-400 space-y-1">
                  <li>• Speak or have someone speak near your device</li>
                  <li>• Real-time captions appear automatically</li>
                  <li>• Export transcript as text file</li>
                </ul>
              </div>
            </>
          )}

          {hearingMode === 'sounds' && (
            <>
              <div className="mb-6 glass rounded-2xl border border-white/10 p-6 min-h-[400px] max-h-[500px] overflow-y-auto">
                <div className="flex items-center gap-2 mb-4">
                  {soundDetectionActive && <Circle className="w-3 h-3 fill-green-500 text-green-500 animate-pulse" />}
                  <h2 className="text-xl md:text-2xl font-bold">Sound Events</h2>
                  {soundDetectionActive && aiClassifierReady && (
                    <span className="text-sm text-gray-400 flex items-center gap-1">
                      <Sparkles className="w-4 h-4" /> AI-Powered
                    </span>
                  )}
                </div>
                
                {soundEvents.length === 0 && !soundDetectionActive && (
                  <div className="text-center py-12 text-gray-400">
                    <Volume className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p className="text-lg mb-2">No sounds detected yet</p>
                    <p className="text-sm">Start AI sound detection to get real-time alerts</p>
                    {!aiClassifierReady && (
                      <p className="text-xs mt-2 text-yellow-500 flex items-center justify-center gap-1">
                        <Zap className="w-3 h-3" />
                        <span>AI classifier initializing...</span>
                      </p>
                    )}
                  </div>
                )}
                
                {soundEvents.length === 0 && soundDetectionActive && (
                  <div className="text-center py-12 text-gray-400">
                    <Volume className="w-12 h-12 mx-auto mb-3 animate-pulse" />
                    <p className="text-lg mb-2">AI listening for sounds...</p>
                    <p className="text-sm">Make a sound to test detection</p>
                    <p className="text-xs mt-2 text-green-500 flex items-center justify-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      <span>Using advanced audio analysis</span>
                    </p>
                  </div>
                )}
                
                <div className="space-y-3">
                  {soundEvents.map((event) => (
                    <div key={event.id} className={`p-4 rounded-lg border-2 ${getUrgencyColor(event.urgency)} transition-all animate-fadeIn`}>
                      <div className="flex items-start gap-3">
                        {renderSoundIcon(event.icon)}
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className="font-bold text-sm uppercase">{event.soundType.replace(/_/g, ' ')}</span>
                            <span className={`text-xs px-2 py-0.5 rounded-full ${
                              event.urgency === 'urgent' ? 'bg-red-500' :
                              event.urgency === 'attention' ? 'bg-yellow-500' :
                              'bg-blue-500'
                            }`}>
                              {event.urgency}
                            </span>
                            <span className="text-xs text-gray-400">{event.volume}%</span>
                            <span className="text-xs px-2 py-0.5 rounded-full bg-white/10">
                              {event.confidence}% confident
                            </span>
                          </div>
                          <p className="text-sm text-gray-300 mb-1">{event.description}</p>
                          <p className="text-xs text-gray-500">{event.timestamp}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                  
                  <div ref={soundsEndRef} />
                </div>
              </div>

              <div className="space-y-3">
                {!soundDetectionActive ? (
                  <button
                    onClick={startSoundDetection}
                    disabled={!aiClassifierReady}
                    className="w-full glass-button py-4 md:py-5 rounded-xl font-semibold text-base md:text-lg border border-white/20 hover:border-white/40 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {aiClassifierReady ? (
                      <>
                        <Sparkles className="w-5 h-5" />
                        <span>Start AI Sound Detection</span>
                      </>
                    ) : (
                      <>
                        <Zap className="w-5 h-5 animate-pulse" />
                        <span>Initializing AI...</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    onClick={stopSoundDetection}
                    className="w-full glass-button py-4 md:py-5 rounded-xl font-semibold text-base md:text-lg border border-red-500/50 hover:border-red-500/70 transition-all flex items-center justify-center gap-2"
                  >
                    <MicOff className="w-5 h-5" />
                    <span>Stop Detection</span>
                  </button>
                )}

                {soundEvents.length > 0 && (
                  <>
                    <button
                      onClick={exportSoundLog}
                      className="w-full glass py-3 md:py-4 rounded-xl font-semibold text-sm md:text-base border border-white/20 hover:border-white/40 transition-all flex items-center justify-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      <span>Export Sound Log ({soundEvents.length} events)</span>
                    </button>
                    
                    <button
                      onClick={clearSoundEvents}
                      className="w-full glass py-2 md:py-3 rounded-xl font-semibold text-sm border border-white/10 hover:border-white/20 transition-all flex items-center justify-center gap-2"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Clear Log</span>
                    </button>
                  </>
                )}
              </div>

              <div className="mt-6 glass p-4 rounded-xl border border-white/10">
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="w-4 h-4" />
                  <h3 className="font-bold text-sm">AI-Powered Detection</h3>
                </div>
                <ul className="text-xs text-gray-400 space-y-1">
                  <li>• Advanced audio frequency analysis</li>
                  <li>• Detects speech and environmental sounds</li>
                  <li>• Visual flash alerts + haptic vibration feedback</li>
                  <li>• Export detailed logs with timestamps</li>
                </ul>
              </div>
            </>
          )}
        </div>
      )}

      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => setShowHistoryModal(false)}>
          <div className="glass max-w-2xl w-full max-h-[80vh] overflow-y-auto rounded-2xl border border-white/20 p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5" />
                <h2 className="text-xl font-bold">Conversation History</h2>
              </div>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="glass px-3 py-1 rounded-lg text-sm border border-white/20 hover:border-white/40 flex items-center gap-1"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>
            <div className="space-y-3">
              {conversationHistory.map((msg, idx) => (
                <div key={idx} className={`p-3 rounded-lg ${msg.role === 'user' ? 'glass border border-white/10' : 'glass-active border border-white/20'}`}>
                  <div className="text-xs text-gray-400 mb-1 flex items-center gap-1">
                    {msg.role === 'user' ? <Eye className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
                    <span>{msg.role === 'user' ? 'You' : 'Navya'} · {new Date(msg.timestamp).toLocaleTimeString()}</span>
                  </div>
                  <p className="text-sm">{msg.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App