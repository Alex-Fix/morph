/// <reference lib="webworker" />
import { serveTool } from '../../core/tool-runner/worker-host';
import { AudioJob, AudioResult } from './audio-format';
import { convertAudio } from './audio-convert';

serveTool<AudioJob, AudioResult>((job, progress) => convertAudio(job, progress));
