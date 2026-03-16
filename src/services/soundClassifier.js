class SoundClassifier {
  constructor() {
    this.isInitialized = false
    this.audioContext = null
    this.analyser = null
    this.mediaStream = null
    this.isListening = false
  }

  async initialize() {
    if (this.isInitialized) return true

    try {
      console.log('Initializing Sound Classifier...')
      this.isInitialized = true
      console.log('Classifier ready')
      return true
      
    } catch (error) {
      console.error('Failed to initialize:', error)
      return false
    }
  }

  async startListening(onSoundDetected) {
    if (!this.isInitialized) {
      console.error('Not initialized!')
      return false
    }

    try {
      console.log('Starting sound detection...')
      
      // Get microphone access
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          sampleRate: 44100
        }
      })

      console.log('Microphone granted')

      // Create audio context
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)()
      const source = this.audioContext.createMediaStreamSource(this.mediaStream)
      
      this.analyser = this.audioContext.createAnalyser()
      this.analyser.fftSize = 8192
      this.analyser.smoothingTimeConstant = 0.2
      
      source.connect(this.analyser)

      console.log('Audio analyzer ready, starting classification loop...')

      // Start classification loop
      this.isListening = true
      this.classifyAudio(onSoundDetected)
      
      console.log('Detection active - speak or make sounds!')
      return true
      
    } catch (error) {
      console.error('Failed to start:', error)
      return false
    }
  }

  classifyAudio(callback) {
    const bufferLength = this.analyser.frequencyBinCount
    const freqData = new Uint8Array(bufferLength)
    const timeData = new Uint8Array(bufferLength)
    
    let lastDetectionTime = 0
    const cooldown = 2000
    let peakVolume = 0
    let framesSincePeak = 0
    let frameCount = 0

    const analyze = () => {
      if (!this.isListening) {
        console.log('Listening stopped, exiting loop')
        return
      }

      this.analyser.getByteFrequencyData(freqData)
      this.analyser.getByteTimeDomainData(timeData)

      const features = this.extractFeatures(freqData, timeData, bufferLength)
      
      frameCount++
      if (frameCount % 30 === 0) {
        console.log('Live Audio - Volume:', features.volume + '%', 'Bass:', features.bass, 'Mid:', features.mid, 'High:', features.high)
      }
      
      if (features.volume > peakVolume) {
        peakVolume = features.volume
        framesSincePeak = 0
      } else {
        framesSincePeak++
      }

      if (features.volume > 1) {
        console.log('Sound detected! Volume:', features.volume + '%')
        
        const now = Date.now()
        
        if (now - lastDetectionTime > cooldown) {
          features.attack = framesSincePeak < 5 ? 'sharp' : 'gradual'
          features.peakVolume = peakVolume
          
          console.log('Attempting classification...', { attack: features.attack, peakVolume })
          
          const classification = this.classifySound(features)
          
          if (classification) {
            console.log('Classified as:', classification)
            lastDetectionTime = now
            callback(classification)
            
            peakVolume = 0
            framesSincePeak = 0
          } else {
            console.log('No classification matched')
          }
        } else {
          const timeLeft = Math.round((cooldown - (now - lastDetectionTime)) / 1000)
          console.log('Cooldown active (' + timeLeft + 's remaining)')
        }
      }

      requestAnimationFrame(analyze)
    }

    console.log('Starting analysis loop...')
    analyze()
  }

  extractFeatures(freqData, timeData, length) {
    let volumeSum = 0
    for (let i = 0; i < length; i++) {
      volumeSum += freqData[i]
    }
    const volume = Math.round((volumeSum / length / 255) * 100)

    const bins = {
      subBass: { start: 0, end: Math.floor(length * 0.02) },
      bass: { start: Math.floor(length * 0.02), end: Math.floor(length * 0.05) },
      lowMid: { start: Math.floor(length * 0.05), end: Math.floor(length * 0.1) },
      mid: { start: Math.floor(length * 0.1), end: Math.floor(length * 0.2) },
      highMid: { start: Math.floor(length * 0.2), end: Math.floor(length * 0.4) },
      high: { start: Math.floor(length * 0.4), end: Math.floor(length * 0.7) },
      veryHigh: { start: Math.floor(length * 0.7), end: length }
    }

    const bandEnergies = {}
    for (const [band, range] of Object.entries(bins)) {
      let sum = 0
      for (let i = range.start; i < range.end; i++) {
        sum += freqData[i]
      }
      bandEnergies[band] = Math.round(sum / (range.end - range.start))
    }

    let weightedSum = 0
    let totalSum = 0
    for (let i = 0; i < length; i++) {
      weightedSum += freqData[i] * i
      totalSum += freqData[i]
    }
    const spectralCentroid = totalSum > 0 ? weightedSum / totalSum / length : 0

    let zeroCrossings = 0
    for (let i = 1; i < timeData.length; i++) {
      if ((timeData[i] >= 128 && timeData[i-1] < 128) || 
          (timeData[i] < 128 && timeData[i-1] >= 128)) {
        zeroCrossings++
      }
    }
    const zeroCrossingRate = zeroCrossings / timeData.length

    return {
      volume,
      ...bandEnergies,
      spectralCentroid,
      zeroCrossingRate
    }
  }

  classifySound(features) {
    const { volume, subBass, bass, lowMid, mid, highMid, high, veryHigh, spectralCentroid, zeroCrossingRate, attack } = features

    console.log('Classification attempt:', { volume, bass, mid, high, attack })

    if (attack === 'sharp' && volume > 10 && bass > 20 && lowMid > 15 && mid > 10) {
      console.log('Matched: KNOCK/BANG')
      return {
        type: 'knock',
        confidence: 85,
        volume,
        urgency: 'attention',
        icon: 'HandMetal',
        description: 'Knock or bang detected'
      }
    }

    if (highMid > 25 && high > 20 && veryHigh > 15 && volume > 8 && volume < 80 && zeroCrossingRate < 0.3) {
      console.log('Matched: DOORBELL')
      return {
        type: 'doorbell',
        confidence: 75,
        volume,
        urgency: 'attention',
        icon: 'Bell',
        description: 'Doorbell or chime detected'
      }
    }

    if (veryHigh > 30 && volume > 15 && spectralCentroid > 0.6) {
      console.log('Matched: ALARM')
      return {
        type: 'alarm',
        confidence: 80,
        volume,
        urgency: 'urgent',
        icon: 'AlertTriangle',
        description: 'Alarm or siren detected!'
      }
    }

    if (high > 25 && highMid > 20 && volume > 10 && volume < 75) {
      console.log('Matched: PHONE')
      return {
        type: 'phone_ring',
        confidence: 70,
        volume,
        urgency: 'attention',
        icon: 'Phone',
        description: 'Phone ringing'
      }
    }

    if (mid > 20 && lowMid > 15 && zeroCrossingRate > 0.15 && zeroCrossingRate < 0.4 && volume > 5 && volume < 70) {
      console.log('Matched: SPEECH')
      return {
        type: 'speech',
        confidence: 65,
        volume,
        urgency: 'info',
        icon: 'MessageCircle',
        description: 'Someone speaking'
      }
    }

    if (attack === 'sharp' && zeroCrossingRate > 0.35 && volume > 12 && bass > 15 && mid > 20) {
      console.log('Matched: DOG BARK')
      return {
        type: 'dog_bark',
        confidence: 70,
        volume,
        urgency: 'attention',
        icon: 'Volume2',
        description: 'Dog barking'
      }
    }

    if (bass > 20 && subBass > 18 && volume > 8 && attack === 'gradual') {
      console.log('Matched: APPLIANCE')
      return {
        type: 'appliance',
        confidence: 60,
        volume,
        urgency: 'info',
        icon: 'Volume2',
        description: 'Appliance or motor running'
      }
    }

    if (volume > 20) {
      console.log('Matched: LOUD NOISE (fallback)')
      return {
        type: 'loud_noise',
        confidence: 70,
        volume,
        urgency: 'urgent',
        icon: 'Volume2',
        description: 'Very loud sound - ' + volume + '% volume'
      }
    }

    if (volume > 1) {
      console.log('Matched: GENERIC SOUND (fallback)')
      return {
        type: 'sound',
        confidence: 50,
        volume,
        urgency: 'info',
        icon: 'Volume2',
        description: 'Sound detected - ' + volume + '% volume'
      }
    }

    console.log('No match - volume too low or pattern does not fit')
    return null
  }

  stop() {
    console.log('Stopping classifier...')
    
    this.isListening = false
    
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop())
      console.log('Microphone released')
    }
    
    if (this.audioContext) {
      this.audioContext.close()
      console.log('Audio context closed')
    }
    
    console.log('Stopped')
  }
}

export default new SoundClassifier()