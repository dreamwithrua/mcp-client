/**
 * 브라우저 콘솔에서 채팅 API를 테스트하기 위한 헬퍼 함수들
 * 
 * 사용법:
 * 1. 브라우저 개발자 도구 열기 (F12)
 * 2. Console 탭에서 이 파일의 함수들을 사용하거나
 * 3. Network 탭에서 요청/응답을 모니터링
 */

/**
 * 기본 채팅 메시지 전송 테스트
 * @param {string} message - 전송할 메시지
 * @returns {Promise<string>} - AI 응답 텍스트
 */
window.testChatMessage = async function(message) {
  console.group('🧪 채팅 메시지 테스트');
  console.log('📤 전송 메시지:', message);
  
  try {
    const startTime = performance.now();
    
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            role: 'user',
            content: message
          }
        ]
      })
    });

    const ttfb = performance.now() - startTime;
    console.log(`⏱️ TTFB (Time To First Byte): ${ttfb.toFixed(2)}ms`);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ HTTP 에러:', response.status, errorText);
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    console.log('✅ 응답 상태:', response.status);
    console.log('📡 응답 타입:', response.headers.get('content-type'));
    console.log('📥 스트리밍 시작...');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';
    let chunkCount = 0;
    const firstChunkTime = performance.now();

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        const totalTime = performance.now() - startTime;
        const streamingTime = performance.now() - firstChunkTime;
        console.log(`📊 통계:`);
        console.log(`   - 총 시간: ${totalTime.toFixed(2)}ms`);
        console.log(`   - 스트리밍 시간: ${streamingTime.toFixed(2)}ms`);
        console.log(`   - 청크 수: ${chunkCount}`);
        console.log(`   - 총 문자 수: ${fullText.length}`);
        console.log('✅ 스트리밍 완료');
        console.log('📝 전체 응답:', fullText);
        console.groupEnd();
        return fullText;
      }

      const chunk = decoder.decode(value, { stream: true });
      const lines = chunk.split('\n');

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6);
          if (data === '[DONE]') {
            continue;
          }

          try {
            const parsed = JSON.parse(data);
            if (parsed.text) {
              fullText += parsed.text;
              chunkCount++;
              // 실시간으로 청크 표시 (너무 많이 출력되지 않도록 제한)
              if (chunkCount <= 5 || chunkCount % 10 === 0) {
                console.log(`📝 청크 #${chunkCount}:`, parsed.text.substring(0, 50) + '...');
              }
            }
            if (parsed.error) {
              console.error('❌ 스트리밍 에러:', parsed.error);
              throw new Error(parsed.error);
            }
          } catch (e) {
            // JSON 파싱 에러 무시 (불완전한 청크)
          }
        }
      }
    }
  } catch (error) {
    console.error('❌ 에러 발생:', error);
    console.groupEnd();
    throw error;
  }
};

/**
 * 대화 히스토리를 포함한 채팅 테스트
 * @param {Array<{role: string, content: string}>} messages - 메시지 히스토리
 * @returns {Promise<string>} - AI 응답 텍스트
 */
window.testChatWithHistory = async function(messages) {
  console.group('🧪 채팅 히스토리 테스트');
  console.log('📤 전송 메시지 수:', messages.length);
  console.log('📋 메시지 히스토리:', messages);
  
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ HTTP 에러:', response.status, errorText);
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        console.log('✅ 완료:', fullText);
        console.groupEnd();
        return fullText;
      }

      const chunk = decoder.decode(value);
      const lines = chunk.split('\n');

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6);
          if (data === '[DONE]') {
            continue;
          }

          try {
            const parsed = JSON.parse(data);
            if (parsed.text) {
              fullText += parsed.text;
            }
          } catch (e) {}
        }
      }
    }
  } catch (error) {
    console.error('❌ 에러 발생:', error);
    console.groupEnd();
    throw error;
  }
};

/**
 * 네트워크 요청 상세 정보 확인
 */
window.inspectChatRequest = async function(message) {
  console.group('🔍 채팅 요청 상세 분석');
  
  const requestBody = {
    messages: [
      {
        role: 'user',
        content: message
      }
    ]
  };

  console.log('📤 요청 URL:', '/api/chat');
  console.log('📤 요청 메서드:', 'POST');
  console.log('📤 요청 헤더:', {
    'Content-Type': 'application/json'
  });
  console.log('📤 요청 본문:', requestBody);
  console.log('📤 요청 본문 크기:', JSON.stringify(requestBody).length, 'bytes');

  try {
    const startTime = performance.now();
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody)
    });

    const ttfb = performance.now() - startTime;

    console.log('📥 응답 상태:', response.status, response.statusText);
    console.log('📥 응답 헤더:', Object.fromEntries(response.headers.entries()));
    console.log('⏱️ TTFB:', ttfb.toFixed(2), 'ms');

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ 에러 응답:', errorText);
      console.groupEnd();
      return;
    }

    // 첫 번째 청크만 읽어서 확인
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const { done, value } = await reader.read();
    
    if (!done && value) {
      const firstChunk = decoder.decode(value);
      console.log('📥 첫 번째 청크:', firstChunk.substring(0, 200));
    }

    console.groupEnd();
  } catch (error) {
    console.error('❌ 에러 발생:', error);
    console.groupEnd();
  }
};

/**
 * 빠른 테스트 스위트 실행
 */
window.runQuickTest = async function() {
  console.group('🚀 빠른 테스트 스위트');
  
  const tests = [
    {
      name: '기본 메시지 테스트',
      message: '안녕하세요'
    },
    {
      name: '긴 메시지 테스트',
      message: '오늘 날씨가 어때요? 내일은 비가 올까요?'
    }
  ];

  for (const test of tests) {
    console.log(`\n📋 테스트: ${test.name}`);
    try {
      await testChatMessage(test.message);
      console.log(`✅ ${test.name} 통과`);
    } catch (error) {
      console.error(`❌ ${test.name} 실패:`, error);
    }
    // 테스트 간 대기
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  console.groupEnd();
};

// 사용 예시 출력
console.log(`
🧪 채팅 테스트 헬퍼 함수가 로드되었습니다!

사용 가능한 함수:
- testChatMessage('메시지') - 기본 메시지 전송 테스트
- testChatWithHistory([...]) - 히스토리 포함 테스트
- inspectChatRequest('메시지') - 요청 상세 분석
- runQuickTest() - 빠른 테스트 스위트 실행

예시:
  testChatMessage('안녕하세요!')
  runQuickTest()
`);

