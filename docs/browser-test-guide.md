# 브라우저 개발자 도구를 활용한 채팅 메시지 전송 테스트 가이드

## 1. 개발 서버 실행 확인

개발 서버가 실행 중인지 확인하세요:
- 터미널에서 `pnpm dev` 실행 확인
- 브라우저에서 `http://localhost:3000` 접속 확인

## 2. 브라우저 개발자 도구 열기

- **Chrome/Edge**: `F12` 또는 `Ctrl+Shift+I` (Windows) / `Cmd+Option+I` (Mac)
- **Firefox**: `F12` 또는 `Ctrl+Shift+I` (Windows) / `Cmd+Option+I` (Mac)

## 3. Network 탭에서 요청 모니터링

### 3.1 Network 탭 설정
1. 개발자 도구에서 **Network** 탭 클릭
2. 필터에서 **Fetch/XHR** 선택 (또는 **All** 선택)
3. **Preserve log** 체크 (페이지 새로고침 시에도 로그 유지)

### 3.2 채팅 메시지 전송 테스트
1. 채팅 입력창에 메시지 입력 (예: "안녕하세요")
2. 전송 버튼 클릭 또는 `Enter` 키 입력
3. Network 탭에서 `/api/chat` 요청 확인

### 3.3 확인 사항
- **요청 상태**: Status가 `200`인지 확인
- **요청 헤더**: `Content-Type: application/json` 확인
- **요청 페이로드**: 
  ```json
  {
    "messages": [
      {
        "role": "user",
        "content": "안녕하세요"
      }
    ]
  }
  ```
- **응답 타입**: `text/event-stream` (SSE 스트리밍)
- **응답 데이터**: `data: {"text":"..."}` 형식의 청크들이 스트리밍되는지 확인

## 4. Console 탭에서 로그 확인

### 4.1 개발 모드 로그
개발 모드(`NODE_ENV=development`)에서 다음 로그가 출력됩니다:

**클라이언트 로그** (`app/page.tsx`):
```javascript
[Chat] Sending X messages to API
[Chat] History: X previous messages
```

**서버 로그** (`app/api/chat/route.ts`):
```javascript
[Chat API] History length: X messages
[Chat API] Last message: ...
```

### 4.2 에러 확인
- 네트워크 에러: `Failed to fetch` 또는 `NetworkError`
- API 에러: `Failed to get response` 또는 `500 Internal Server Error`
- 스트리밍 에러: `No response body` 또는 `Streaming failed`

## 5. 브라우저 콘솔에서 직접 테스트

브라우저 콘솔에서 다음 스크립트를 실행하여 API를 직접 테스트할 수 있습니다:

### 5.1 기본 메시지 전송 테스트
```javascript
async function testChatMessage(message) {
  try {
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

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';

    console.log('📤 요청 전송:', message);
    console.log('📥 응답 스트리밍 시작...');

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value);
      const lines = chunk.split('\n');

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6);
          if (data === '[DONE]') {
            console.log('✅ 스트리밍 완료');
            console.log('📝 전체 응답:', fullText);
            return fullText;
          }

          try {
            const parsed = JSON.parse(data);
            if (parsed.text) {
              fullText += parsed.text;
              process.stdout?.write(parsed.text) || console.log(parsed.text);
            }
            if (parsed.error) {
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
    throw error;
  }
}

// 사용 예시
testChatMessage('안녕하세요! 테스트 메시지입니다.');
```

### 5.2 대화 히스토리 포함 테스트
```javascript
async function testChatWithHistory() {
  const messages = [
    {
      role: 'user',
      content: '안녕하세요'
    },
    {
      role: 'assistant',
      content: '안녕하세요! 무엇을 도와드릴까요?'
    },
    {
      role: 'user',
      content: '오늘 날씨가 어때요?'
    }
  ];

  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ messages })
  });

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = '';

  console.log('📤 요청 전송 (히스토리 포함):', messages.length, '개 메시지');
  
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const chunk = decoder.decode(value);
    const lines = chunk.split('\n');

    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const data = line.slice(6);
        if (data === '[DONE]') {
          console.log('✅ 완료:', fullText);
          return fullText;
        }

        try {
          const parsed = JSON.parse(data);
          if (parsed.text) {
            fullText += parsed.text;
            console.log('📝 청크:', parsed.text);
          }
        } catch (e) {}
      }
    }
  }
}

testChatWithHistory();
```

### 5.3 파일 첨부 테스트
```javascript
async function testChatWithFile() {
  // 테스트용 이미지 파일 생성 (1x1 픽셀 PNG)
  const testImageBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  
  const messages = [
    {
      role: 'user',
      content: '이 이미지를 설명해주세요',
      attachments: [
        {
          name: 'test.png',
          type: 'image/png',
          size: 95,
          data: testImageBase64
        }
      ]
    }
  ];

  const formData = new FormData();
  formData.append('messages', JSON.stringify(messages));
  formData.append('file_0', JSON.stringify(messages[0].attachments[0]));

  const response = await fetch('/api/chat', {
    method: 'POST',
    body: formData
  });

  console.log('📤 파일 첨부 요청 전송');
  
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const chunk = decoder.decode(value);
    const lines = chunk.split('\n');

    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const data = line.slice(6);
        if (data === '[DONE]') {
          console.log('✅ 완료:', fullText);
          return fullText;
        }

        try {
          const parsed = JSON.parse(data);
          if (parsed.text) {
            fullText += parsed.text;
            console.log('📝 청크:', parsed.text);
          }
        } catch (e) {}
      }
    }
  }
}

testChatWithFile();
```

## 6. 체크리스트

### 요청 전송 확인
- [ ] Network 탭에서 `/api/chat` 요청이 보이는가?
- [ ] 요청 메서드가 `POST`인가?
- [ ] 요청 상태가 `200`인가?
- [ ] 요청 페이로드에 `messages` 배열이 포함되어 있는가?

### 스트리밍 응답 확인
- [ ] 응답 타입이 `text/event-stream`인가?
- [ ] `data: {"text":"..."}` 형식의 청크들이 연속적으로 오는가?
- [ ] 마지막에 `data: [DONE]`이 오는가?
- [ ] UI에 메시지가 실시간으로 표시되는가?

### 에러 처리 확인
- [ ] 네트워크 에러 시 적절한 에러 메시지가 표시되는가?
- [ ] API 에러(500 등) 시 에러 메시지가 표시되는가?
- [ ] 스트리밍 중단 시 에러 처리가 되는가?

### 성능 확인
- [ ] 첫 번째 청크가 빠르게 도착하는가? (TTFB < 2초)
- [ ] 스트리밍이 부드럽게 진행되는가?
- [ ] 메시지 히스토리가 많을 때도 정상 작동하는가?

## 7. 문제 해결

### 문제: 요청이 전송되지 않음
- **확인**: Network 탭에서 요청이 보이는지 확인
- **해결**: 브라우저 콘솔에서 에러 메시지 확인

### 문제: 스트리밍이 작동하지 않음
- **확인**: 응답 헤더에 `Content-Type: text/event-stream` 확인
- **해결**: 서버 로그에서 에러 확인

### 문제: 메시지가 UI에 표시되지 않음
- **확인**: 브라우저 콘솔에서 React 에러 확인
- **해결**: `messages` state 업데이트 로직 확인

### 문제: API 에러 500
- **확인**: 서버 터미널에서 에러 로그 확인
- **해결**: `GEMINI_API_KEY` 환경 변수 확인

## 8. 추가 디버깅 팁

### Performance 탭 활용
1. Performance 탭 열기
2. Record 시작
3. 메시지 전송
4. Record 중지
5. 요청/응답 시간 분석

### Application 탭에서 localStorage 확인
1. Application 탭 열기
2. Local Storage > `http://localhost:3000` 선택
3. 채팅 세션 데이터 확인
4. 메시지가 올바르게 저장되는지 확인

