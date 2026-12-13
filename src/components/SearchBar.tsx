import React, { useState, useEffect, useRef } from 'react';

interface SearchBarProps {
  searchTerm: string;
  onSearchChange: (term: string) => void;
  inputRef?: React.RefObject<HTMLInputElement>;
}

const SearchBar: React.FC<SearchBarProps> = ({ searchTerm, onSearchChange, inputRef }) => {
  const [localValue, setLocalValue] = useState(searchTerm);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  // Sync local value when searchTerm changes externally
  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setLocalValue(searchTerm);
  }, [searchTerm]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setLocalValue(value);

    // Clear previous timeout
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    // Debounce the search callback
    debounceRef.current = setTimeout(() => {
      onSearchChange(value);
    }, 300);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  return (
    <div className="search-bar">
      <input name="search" aria-label="Search by macro theme, task or comments"
        ref={inputRef}
        type="text"
        className="search-input"
        placeholder="Search tasks... (F)"
        title="Search by macro theme or task (F)"
        value={localValue}
        onChange={handleChange}
      />
    </div>
  );
};

export default SearchBar;
