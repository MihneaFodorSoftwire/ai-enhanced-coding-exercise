import React, { useState, useEffect, useRef } from 'react';
import { extractFlashcards } from '../services/llmService';
import { fetchWikipediaContent } from '../services/wikipediaService';
import { FlashcardSet, Flashcard } from '../types';
import { getLLMConfig } from '../config';
import { MockModeToggle } from './MockModeToggle';
import '../styles/InputForm.css';

interface InputFormProps {
  setFlashcardSet: React.Dispatch<React.SetStateAction<FlashcardSet | null>>;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
}

const InputForm: React.FC<InputFormProps> = ({ setFlashcardSet, setLoading, setError }) => {
  const [isUrlInput, setIsUrlInput] = useState(true);
  const [input, setInput] = useState('');
  const [useMockMode, setUseMockMode] = useState(false);
  const jsonFileInputRef = useRef<HTMLInputElement>(null);
  const csvFileInputRef = useRef<HTMLInputElement>(null);
  
  useEffect(() => {
    const savedSetting = localStorage.getItem('use_mock_mode');
    if (savedSetting) {
      setUseMockMode(savedSetting === 'true');
    }
  }, []);


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!input.trim()) {
      setError('Please enter a Wikipedia URL or text');
      return;
    }

    const config = getLLMConfig();
    
    if (!config.defaultApiKey || !config.defaultApiKey.trim()) {
      setError('Please set your API key in LLM Settings');
      return;
    }

    setLoading(true);

    try {
      let content = input;
      let source = 'Custom text';

      if (isUrlInput) {
        if (!isValidWikipediaUrl(input)) {
          setError('Please enter a valid Wikipedia URL');
          setLoading(false);
          return;
        }

        const wikiContent = await fetchWikipediaContent(input);
        content = wikiContent.content;
        source = input;
      }

      const flashcards = await extractFlashcards(content, undefined, useMockMode);

      setFlashcardSet({
        title: isUrlInput ? extractTitleFromUrl(input) : 'Custom Text Flashcards',
        source: source,
        cards: flashcards,
        createdAt: new Date()
      });
    } catch (error) {
      setError(`Error: ${error instanceof Error ? error.message : 'Unknown error occurred'}`);
    } finally {
      setLoading(false);
    }
  };

  const isValidWikipediaUrl = (url: string): boolean => {
    try {
      const parsedUrl = new URL(url);
      return parsedUrl.hostname.includes('wikipedia.org') && parsedUrl.pathname.length > 1;
    } catch {
      return false;
    }
  };

  const extractTitleFromUrl = (url: string): string => {
    try {
      const parsedUrl = new URL(url);
      const pathParts = parsedUrl.pathname.split('/');
      const lastPart = pathParts[pathParts.length - 1];
      return lastPart.replace(/_/g, ' ');
    } catch {
      return 'Wikipedia Flashcards';
    }
  };

  const handleJsonImport = () => {
    jsonFileInputRef.current?.click();
  };

  const handleCsvImport = () => {
    csvFileInputRef.current?.click();
  };

  const handleJsonFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setError(null);
    setLoading(true);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const jsonData = JSON.parse(e.target?.result as string);
        
        // Validate JSON structure
        if (!jsonData.cards || !Array.isArray(jsonData.cards)) {
          throw new Error('Invalid JSON format. Expected structure: { "title": "...", "cards": [...] }');
        }

        // Validate each card
        const validCards: Flashcard[] = jsonData.cards.map((card: any, index: number) => {
          if (!card.question || !card.answer) {
            throw new Error(`Invalid card at index ${index}. Each card must have 'question' and 'answer' fields.`);
          }
          return {
            id: card.id || `imported-${Date.now()}-${index}`,
            question: card.question,
            answer: card.answer
          };
        });

        const flashcardSet: FlashcardSet = {
          title: jsonData.title || file.name.replace('.json', ''),
          source: `Imported from ${file.name}`,
          cards: validCards,
          createdAt: new Date()
        };

        setFlashcardSet(flashcardSet);
      } catch (error) {
        setError(`Error reading JSON file: ${error instanceof Error ? error.message : 'Invalid JSON format'}`);
      } finally {
        setLoading(false);
        // Reset file input
        if (jsonFileInputRef.current) {
          jsonFileInputRef.current.value = '';
        }
      }
    };

    reader.onerror = () => {
      setError('Error reading file');
      setLoading(false);
    };

    reader.readAsText(file);
  };

  const handleCsvFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setError(null);
    setLoading(true);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const csvContent = e.target?.result as string;
        const lines = csvContent.split('\n').filter(line => line.trim());
        
        if (lines.length < 2) {
          throw new Error('CSV file must contain at least a header row and one data row');
        }

        const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
        const questionIndex = headers.findIndex(h => h.includes('question'));
        const answerIndex = headers.findIndex(h => h.includes('answer'));

        if (questionIndex === -1 || answerIndex === -1) {
          throw new Error('CSV file must contain columns with "question" and "answer" in their names');
        }

        const cards: Flashcard[] = [];
        for (let i = 1; i < lines.length; i++) {
          const columns = lines[i].split(',').map(col => col.trim().replace(/^"|"$/g, ''));
          
          if (columns.length > questionIndex && columns.length > answerIndex) {
            const question = columns[questionIndex]?.trim();
            const answer = columns[answerIndex]?.trim();
            
            if (question && answer) {
              cards.push({
                id: `imported-csv-${Date.now()}-${i}`,
                question,
                answer
              });
            }
          }
        }

        if (cards.length === 0) {
          throw new Error('No valid flashcards found in CSV file');
        }

        const flashcardSet: FlashcardSet = {
          title: file.name.replace('.csv', ''),
          source: `Imported from ${file.name}`,
          cards,
          createdAt: new Date()
        };

        setFlashcardSet(flashcardSet);
      } catch (error) {
        setError(`Error reading CSV file: ${error instanceof Error ? error.message : 'Invalid CSV format'}`);
      } finally {
        setLoading(false);
        // Reset file input
        if (csvFileInputRef.current) {
          csvFileInputRef.current.value = '';
        }
      }
    };

    reader.onerror = () => {
      setError('Error reading file');
      setLoading(false);
    };

    reader.readAsText(file);
  };

  return (
    <div className="input-form-container">
      <form onSubmit={handleSubmit}>
        <div className="input-type-selector">
          <button
            type="button"
            className={isUrlInput ? 'active' : ''}
            onClick={() => setIsUrlInput(true)}
          >
            Wikipedia URL
          </button>
          <button
            type="button"
            className={!isUrlInput ? 'active' : ''}
            onClick={() => setIsUrlInput(false)}
          >
            Custom Text
          </button>
        </div>

        <div className="form-group">
          <label htmlFor="input">
            {isUrlInput ? 'Wikipedia URL' : 'Text to extract flashcards from'}
          </label>
          <textarea
            id="input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isUrlInput
                ? 'https://en.wikipedia.org/wiki/Artificial_intelligence'
                : 'Paste your text here...'
            }
            rows={isUrlInput ? 1 : 10}
          />
        </div>

        <MockModeToggle onChange={setUseMockMode} />
        
        <div className="button-group">
          <button className="submit-button" type="submit">Generate Flashcards</button>
          <button className="import-button" type="button" onClick={handleJsonImport}>
            Import JSON
          </button>
          <button className="import-button" type="button" onClick={handleCsvImport}>
            Import CSV
          </button>
        </div>
        
        {/* Hidden file inputs */}
        <input
          ref={jsonFileInputRef}
          type="file"
          accept=".json"
          onChange={handleJsonFileChange}
          style={{ display: 'none' }}
        />
        <input
          ref={csvFileInputRef}
          type="file"
          accept=".csv"
          onChange={handleCsvFileChange}
          style={{ display: 'none' }}
        />
      </form>
    </div>
  );
};

export default InputForm;
